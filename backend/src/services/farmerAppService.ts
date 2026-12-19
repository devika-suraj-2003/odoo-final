// The farmer's own app: log in, see prices and the next free slot, book, and follow bookings.
// Every function takes the farmer id from the login token, so a farmer only ever sees their own data.
import { randomInt } from "node:crypto";
import type { Crop, MachineType } from "@prisma/client";
import bcrypt from "bcryptjs";
import { FARMER_CODE, WORKING_HOURS } from "../lib/config";
import { HttpError, orConflict } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { HOUR, istDate, MINUTE } from "../lib/time";
import { signFarmerToken } from "../middleware/farmerAuth";
import { createBooking, nextFree } from "./bookingService";
import { bookingInclude, toBooking } from "./bookingView";
import { getPassbook, getPublicBill } from "./khataService";
import * as ledgerService from "./ledgerService";
import { messageService } from "./messageService";
import { cropSeason, getRate, seasonFor } from "./pricingService";
import { queuePositions } from "./queueService";
import { enoughRain } from "./rainService";

// ---------- SMS codes ----------

/**
 * Saves a new code for the phone and sends it as a Hindi message. The phone may be new: it is also used to sign up.
 * No real SMS goes out, so outside production the code comes back and the app shows it on screen.
 */
export async function requestOtp(phone: string) {
  const last = await prisma.farmerCode.findUnique({ where: { phone } });
  if (last && Date.now() - last.sentAt.getTime() < FARMER_CODE.resendSeconds * 1000) {
    throw new HttpError(429, `Wait ${FARMER_CODE.resendSeconds} seconds before asking for a new code`);
  }
  const code = String(randomInt(1000, 10_000));
  const saved = {
    codeHash: await bcrypt.hash(code, 8), tries: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + FARMER_CODE.minutes * MINUTE),
  };
  const { textHi } = await prisma.$transaction(async (tx) => {
    await tx.farmerCode.upsert({ where: { phone }, create: { phone, ...saved }, update: saved });
    return messageService.create({ phone }, "FARMER_CODE", { otp: code }, tx);
  });
  const demo = process.env.NODE_ENV === "production" ? {} : { demoCode: code, textHi };
  return { sent: false, minutes: FARMER_CODE.minutes, ...demo };
}

const expired = (status: 400 | 401) => new HttpError(status, "The code has expired. Ask for a new one.", { code: "expired" });

/** Checks the code and returns its hash for useCode(). `status` is what a wrong or old code answers with. */
async function checkCode(phone: string, code: string, status: 400 | 401) {
  const entry = await prisma.farmerCode.findUnique({ where: { phone } });
  if (!entry || entry.expiresAt < new Date()) throw expired(status);
  // The try is counted before the code is compared, so many guesses at once cannot get past the limit.
  const { count } = await prisma.farmerCode.updateMany({
    where: { phone, codeHash: entry.codeHash, tries: { lt: FARMER_CODE.tries } }, data: { tries: { increment: 1 } },
  });
  if (!count) throw new HttpError(429, "Too many wrong codes. Ask for a new one.", { code: "too many tries" });
  if (!(await bcrypt.compare(code, entry.codeHash))) throw new HttpError(status, "Wrong code", { code: "wrong" });
  return entry.codeHash;
}

/** A code works once. */
async function useCode(tx: Db, phone: string, codeHash: string, status: 400 | 401) {
  const { count } = await tx.farmerCode.deleteMany({ where: { phone, codeHash } });
  if (!count) throw expired(status);
}

// ---------- Login ----------

// Compared when there is no password, so every failure takes equally long.
const NO_FARMER_HASH = bcrypt.hashSync("no such farmer", 10);

const loginFarmer = { id: true, name: true, phone: true, login: { select: { passwordHash: true } } } as const;

function session(farmer: { id: string; name: string; phone: string; login: { passwordHash: string } | null }) {
  return {
    token: signFarmerToken({ farmerId: farmer.id, name: farmer.name }),
    farmer: { id: farmer.id, name: farmer.name, phone: farmer.phone },
    hasPassword: Boolean(farmer.login),
  };
}

export async function loginWithOtp(phone: string, code: string) {
  const codeHash = await checkCode(phone, code, 401);
  const farmer = await prisma.farmer.findUnique({ where: { phone }, select: loginFarmer });
  // They have the phone in hand, so telling them it is not registered gives nothing away.
  if (!farmer) throw new HttpError(404, "This number is not registered yet. Create an account first.", { phone: "not registered" });
  await useCode(prisma, phone, codeHash, 401);
  return session(farmer);
}

/** The same 401 for an unknown phone, a farmer without a password and a wrong password. */
export async function loginWithPassword(phone: string, password: string) {
  const farmer = await prisma.farmer.findUnique({ where: { phone }, select: loginFarmer });
  const ok = await bcrypt.compare(password, farmer?.login?.passwordHash ?? NO_FARMER_HASH);
  if (!farmer?.login || !ok) throw new HttpError(401, "Wrong phone or password");
  return session(farmer);
}

// ---------- Sign-up: farmers only. Staff accounts are never created from a public form ----------

/** Villages a new farmer can pick, one per name */
export async function villages() {
  const rows = await prisma.village.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  const seen = new Set<string>();
  return rows.filter((v) => (seen.has(v.name) ? false : (seen.add(v.name), true)));
}

export interface FarmerSignUp {
  name: string;
  phone: string;
  /** From POST /farmer/otp. */
  code: string;
  villageId: string;
  password: string;
  acres: number;
  crop: Crop;
  cropName?: string;
}

/**
 * A new farmer, or a password for one the office added before. That farmer keeps the name, village, fields
 * and history the office has.
 */
export async function register({ name, phone, code, villageId, password, acres, crop, cropName }: FarmerSignUp) {
  const village = await prisma.village.findUnique({ where: { id: villageId }, select: { id: true, districtId: true } });
  if (!village) throw new HttpError(400, "Pick your village from the list", { villageId: "unknown" });
  const codeHash = await checkCode(phone, code, 400);
  const passwordHash = await bcrypt.hash(password, 10);

  const taken = new HttpError(409, "This number already has an account. Log in, or use an SMS code if you forgot the password.", { phone: "duplicate" });
  const field = {
    name: "My field", villageId: village.id, districtId: village.districtId, acres, enteredValue: acres, enteredUnit: "ACRE", crop,
    cropName: crop === "OTHER" ? cropName : null,
  } as const;
  const farmer = await orConflict(
    prisma.$transaction(async (tx) => {
      const known = await tx.farmer.findUnique({
        where: { phone }, select: { id: true, login: { select: { farmerId: true } }, _count: { select: { fields: true } } },
      });
      if (known?.login) throw taken;
      await useCode(tx, phone, codeHash, 400);
      // A first field, so the farmer can book straight away.
      const account = {
        login: { create: { passwordHash } },
        ...(!known?._count.fields && { fields: { create: field } }),
      };
      return known
        ? tx.farmer.update({ where: { id: known.id }, data: account, select: loginFarmer })
        : tx.farmer.create({ data: { name, phone, villageId: village.id, ...account }, select: loginFarmer });
    }),
    taken,
  );
  return session(farmer);
}

export async function setPassword(farmerId: string, password: string) {
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.farmerLogin.upsert({ where: { farmerId }, create: { farmerId, passwordHash }, update: { passwordHash } });
  return { ok: true };
}

// ---------- The farmer ----------

async function ownFarmer(farmerId: string) {
  const farmer = await prisma.farmer.findUnique({
    where: { id: farmerId },
    select: {
      id: true, name: true, phone: true, language: true, passbookToken: true, billToken: true, login: { select: { farmerId: true } },
      village: { select: { id: true, name: true } },
      group: { select: { id: true, name: true } },
      fields: { orderBy: { createdAt: "asc" }, include: { village: { select: { name: true } } } },
    },
  });
  if (!farmer) throw new HttpError(401, "This account no longer exists");
  return farmer;
}

export async function me(farmerId: string) {
  const { login, fields, ...farmer } = await ownFarmer(farmerId);
  return {
    ...farmer,
    hasPassword: Boolean(login),
    balance: await ledgerService.balance(farmerId),
    fields: fields.map(({ village, ...f }) => ({ ...f, acres: Number(f.acres), villageName: village.name })),
  };
}

// ---------- Price and next free slot ----------

const hoursFor = (acres: number) => Math.max(1, Math.ceil(acres));

async function ownField(farmerId: string, fieldId: string) {
  const field = await prisma.field.findFirst({ where: { id: fieldId, farmerId }, include: { farmer: { select: { groupId: true } } } });
  if (!field) throw new HttpError(404, "Field not found", { fieldId: "not your field" });
  return field;
}

/** Start looking at 6 am on the chosen day, or now if that is later. */
function fromDay(date?: string) {
  const now = new Date();
  if (!date) return now;
  const start = new Date(istDate(date).start.getTime() + WORKING_HOURS.open * HOUR);
  return start > now ? start : now;
}

export async function quote(farmerId: string, machineType: MachineType, fieldId: string, date?: string) {
  const field = await ownField(farmerId, fieldId);
  const acres = Number(field.acres);
  const from = fromDay(date);
  const waitsForRain = machineType === "SEED_DRILL" && field.crop === "SOYBEAN" && !(await enoughRain(field.districtId));
  // The bill uses the rate of the day the machine comes, so the quote must too.
  const rateOn = (at: Date) => getRate(machineType, waitsForRain ? cropSeason(field.crop) : seasonFor(at), field.farmer.groupId);
  let price = await rateOn(from);
  const estQty = price.unit === "ACRE" ? acres : hoursFor(acres);

  let slot = null;
  let noSlot: string | null = null;
  if (!waitsForRain) {
    try {
      slot = await nextFree({ machineType, from, villageId: field.villageId, estQty });
      price = await rateOn(slot.start);
    } catch (err) {
      if (!(err instanceof HttpError) || err.status !== 404) throw err;
      noSlot = err.message;
    }
  }
  const { rate, unit, source } = price;
  const groupRate = source === "GROUP";
  return { machineType, fieldId, unit, rate, estQty, total: Math.round(rate * estQty), groupRate, waitsForRain, slot, noSlot };
}

// ---------- Bookings ----------

export interface FarmerBookingInput {
  machineType: MachineType;
  fieldId: string;
  /** The slot from the quote. Left out only when the booking waits for rain. */
  start?: Date | null;
}

export async function book(farmerId: string, { machineType, fieldId, start }: FarmerBookingInput) {
  const field = await ownField(farmerId, fieldId);
  const open = await prisma.booking.findFirst({
    where: { farmerId, fieldId, machineType, status: { in: ["REQUESTED", "WAITING_RAIN", "CONFIRMED", "IN_PROGRESS"] } },
    select: { token: true },
  });
  if (open) throw new HttpError(409, `You already have token #${open.token} for this field and machine`, { fieldId: "already booked" });
  const farmer = await prisma.farmer.findUniqueOrThrow({ where: { id: farmerId }, select: { phone: true } });
  const { unit } = await getRate(machineType, start ? seasonFor(start) : cropSeason(field.crop), field.farmer.groupId);
  // Bookings are recorded against a staff account; the Request shows it came from the farmer app.
  const office = (await prisma.user.findFirst({ where: { role: "MANAGER" }, select: { id: true } }))
    ?? (await prisma.user.findFirst({ where: { role: "OWNER" }, select: { id: true } }));
  if (!office) throw new HttpError(409, "The office has no manager account yet");
  const request = await prisma.request.create({
    data: { source: "WEB", phone: farmer.phone, farmerId, machineType, note: "Booked by the farmer in the Dharti app" },
  });
  try {
    return await createBooking(
      {
        lines: [{ farmerId, fieldId, estQty: unit === "HOUR" ? hoursFor(Number(field.acres)) : undefined }],
        machineType,
        start: start ?? null,
        requestId: request.id,
      },
      office.id,
    );
  } catch (err) {
    // A clash or a missing time: nothing was booked, so the request goes too.
    await prisma.request.delete({ where: { id: request.id } }).catch(() => undefined);
    throw err;
  }
}

export async function myBookings(farmerId: string) {
  const rows = await prisma.booking.findMany({
    where: { farmerId },
    include: bookingInclude,
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });
  const positions = await queuePositions([...new Set(rows.map((b) => b.machineType))]);
  return rows.map((row) => ({ ...toBooking(row), tokenPosition: positions.get(row.id) ?? null }));
}

/** Jobs, payments, balance and certificate: the same as the farmer's passbook link. */
export const myKhata = async (farmerId: string) => getPassbook((await ownFarmer(farmerId)).passbookToken);

/** The same as the farmer's bill link. */
export const myBill = async (farmerId: string) => getPublicBill((await ownFarmer(farmerId)).billToken);

export async function cancel(farmerId: string, bookingId: string) {
  const booking = await prisma.booking.findFirst({ where: { id: bookingId, farmerId } });
  if (!booking) throw new HttpError(404, "Booking not found");
  // Once the machine is on its way the farmer has to call the office.
  const { count } = await prisma.booking.updateMany({
    where: { id: bookingId, farmerId, status: { in: ["REQUESTED", "WAITING_RAIN", "CONFIRMED"] } },
    data: { status: "CANCELLED" },
  });
  if (!count) throw new HttpError(409, "This booking can no longer be cancelled. Please call the office.");
  const owner = await prisma.user.findFirst({ where: { role: "OWNER" }, select: { id: true } });
  if (owner) {
    await prisma.auditLog.create({
      data: { userId: owner.id, action: "BOOKING_CANCELLED", entity: "Booking", entityId: bookingId, reason: "Cancelled by the farmer in the app" },
    });
  }
  return toBooking(await prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingInclude }));
}
