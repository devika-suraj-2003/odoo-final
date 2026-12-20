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
import { createBooking, freeSlots, nextFree } from "./bookingService";
import { bookingInclude, toBooking } from "./bookingView";
import { getPassbook, getPublicBill } from "./khataService";
import * as ledgerService from "./ledgerService";
import { messageService } from "./messageService";
import { cropSeason, getRate, seasonFor } from "./pricingService";
import { queuePositions } from "./queueService";
import { sendSms, smsProvider } from "./smsGateway";
import { enoughRain } from "./rainService";
import { machineLabel } from "../messages/format";
import { giveSampleHistory } from "./sampleHistory";

// ---------- SMS codes ----------

/**
 * Saves a new code for the phone and sends it as a Hindi message. The phone may be new: it is also used to sign up.
 * With an SMS provider in .env (see services/smsGateway.ts) the code goes to the phone as a real SMS.
 * Without one, or when the SMS fails, outside production the code comes back and the app shows it on screen.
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
  const message = await prisma.$transaction(async (tx) => {
    await tx.farmerCode.upsert({ where: { phone }, create: { phone, ...saved }, update: saved });
    return messageService.create({ phone }, "FARMER_CODE", { otp: code }, tx);
  });
  const { textHi } = message;

  let smsError: string | undefined;
  if (smsProvider()) {
    try {
      // Short English text: one SMS part, and every phone shows it
      await sendSms(phone, `${code} is your Dharti login code. It works for ${FARMER_CODE.minutes} minutes. Do not share it. - Dharti`);
      await prisma.message.update({ where: { id: message.id }, data: { status: "SENT" } });
      return { sent: true, minutes: FARMER_CODE.minutes };
    } catch (err) {
      smsError = err instanceof Error ? err.message : String(err);
      console.error(`[sms] Could not send the code to ${phone}: ${smsError}`);
      await prisma.message.update({ where: { id: message.id }, data: { status: "FAILED" } });
    }
  }
  if (process.env.NODE_ENV === "production") {
    if (smsError) throw new HttpError(429, "Could not send the SMS just now. Try again in a minute, or log in with your password.");
    return { sent: false, minutes: FARMER_CODE.minutes };
  }
  return { sent: false, minutes: FARMER_CODE.minutes, demoCode: code, textHi, ...(smsError && { smsError }) };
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
  await giveSampleHistory(farmer.id);
  return session(farmer);
}

/** The same 401 for an unknown phone, a farmer without a password and a wrong password. */
export async function loginWithPassword(phone: string, password: string) {
  const farmer = await prisma.farmer.findUnique({ where: { phone }, select: loginFarmer });
  const ok = await bcrypt.compare(password, farmer?.login?.passwordHash ?? NO_FARMER_HASH);
  if (!farmer?.login || !ok) throw new HttpError(401, "Wrong phone or password");
  await giveSampleHistory(farmer.id);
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
  await giveSampleHistory(farmer.id);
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
      photo: true, address: true, aadhaarLast4: true, createdAt: true,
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

// ---------- Profile ----------

export interface ProfileInput {
  name?: string;
  /** A small JPEG data URL, or null to take the photo off */
  photo?: string | null;
  address?: string | null;
  /** The whole number is checked, then only its last 4 digits are saved. null takes it off. */
  aadhaar?: string | null;
}

export async function updateProfile(farmerId: string, { name, photo, address, aadhaar }: ProfileInput) {
  await ownFarmer(farmerId);
  await prisma.farmer.update({
    where: { id: farmerId },
    data: {
      ...(name !== undefined && { name }),
      ...(photo !== undefined && { photo }),
      ...(address !== undefined && { address: address || null }),
      ...(aadhaar !== undefined && { aadhaarLast4: aadhaar ? aadhaar.replace(/\s/g, "").slice(-4) : null }),
    },
  });
  return me(farmerId);
}

// ---------- Fields ----------

export interface FieldInput {
  name: string;
  /** The size as the farmer says it, in acres or bigha */
  value: number;
  unit: "ACRE" | "BIGHA";
  crop: Crop;
  cropName?: string | null;
  /** Defaults to the farmer's own village */
  villageId?: string;
  /** A village the farmer types in that is not in the list yet */
  newVillage?: string;
}

async function fieldData(farmerId: string, { name, value, unit, crop, cropName, villageId, newVillage }: FieldInput) {
  const farmer = await prisma.farmer.findUnique({ where: { id: farmerId }, select: { villageId: true, village: true } });
  if (!farmer) throw new HttpError(401, "This account no longer exists");
  if (newVillage) {
    // A village typed by the farmer: reuse one with that name in their district, else add it beside their own village.
    const home = farmer.village;
    const found = await prisma.village.findFirst({ where: { districtId: home.districtId, name: { equals: newVillage, mode: "insensitive" } } });
    villageId = (found ?? (await prisma.village.create({ data: { name: newVillage, districtId: home.districtId, lat: home.lat, lng: home.lng } }))).id;
  }
  const village = await prisma.village.findUnique({
    where: { id: villageId ?? farmer.villageId },
    select: { id: true, districtId: true, district: { select: { bighaToAcre: true } } },
  });
  if (!village) throw new HttpError(400, "Pick the village from the list", { villageId: "unknown" });
  const acres = unit === "BIGHA" ? Math.round(value * Number(village.district.bighaToAcre) * 100) / 100 : value;
  if (acres <= 0) throw new HttpError(400, "The field is too small", { value: "too small" });
  return {
    name, villageId: village.id, districtId: village.districtId, acres, enteredValue: value, enteredUnit: unit, crop,
    cropName: crop === "OTHER" ? cropName ?? null : null,
  };
}

export async function addField(farmerId: string, input: FieldInput) {
  const count = await prisma.field.count({ where: { farmerId } });
  if (count >= 20) throw new HttpError(409, "You can keep up to 20 fields");
  await prisma.field.create({ data: { farmerId, ...(await fieldData(farmerId, input)) } });
  return me(farmerId);
}

export async function updateField(farmerId: string, fieldId: string, input: FieldInput) {
  await ownField(farmerId, fieldId);
  await prisma.field.update({ where: { id: fieldId }, data: await fieldData(farmerId, input) });
  return me(farmerId);
}

/** A field with bookings stays, so the farmer's history and bills keep their field. */
export async function deleteField(farmerId: string, fieldId: string) {
  await ownField(farmerId, fieldId);
  const [count, bookings] = await Promise.all([
    prisma.field.count({ where: { farmerId } }),
    prisma.booking.count({ where: { fieldId } }),
  ]);
  if (count <= 1) throw new HttpError(409, "Keep at least one field, so you can book machines");
  if (bookings) throw new HttpError(409, "This field has bookings, so it stays in your history. You can change its name or size instead.");
  await prisma.field.delete({ where: { id: fieldId } });
  return me(farmerId);
}

// ---------- How long machines and tools were used ----------

const minutesBetween = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / MINUTE));

/** When each machine and each tool was taken and given back, and the time used. Running ones count up to now. */
export async function usage(farmerId: string) {
  const now = new Date();
  const [jobs, rentals, farmer] = await Promise.all([
    prisma.job.findMany({
      where: { booking: { farmerId }, startedAt: { not: null } },
      select: {
        startedAt: true, endedAt: true, stuckMinutes: true,
        booking: { select: { id: true, token: true, machineType: true, field: { select: { name: true } }, machine: { select: { name: true } } } },
      },
      orderBy: { startedAt: "desc" },
      take: 100,
    }),
    prisma.toolRental.findMany({
      where: { farmerId },
      select: { id: true, days: true, outAt: true, dueAt: true, inAt: true, tool: { select: { code: true, type: true } } },
      orderBy: { outAt: "desc" },
      take: 100,
    }),
    prisma.farmer.findUnique({ where: { id: farmerId }, select: { createdAt: true } }),
  ]);
  const machines = jobs.map(({ startedAt, endedAt, stuckMinutes, booking }) => ({
    bookingId: booking.id,
    token: booking.token,
    machineType: booking.machineType,
    machineName: booking.machine?.name ?? null,
    fieldName: booking.field.name,
    takenAt: startedAt!,
    returnedAt: endedAt,
    minutes: minutesBetween(startedAt!, endedAt ?? now),
    stuckMinutes,
    running: !endedAt,
  }));
  const tools = rentals.map(({ id, days, outAt, dueAt, inAt, tool }) => ({
    id,
    toolCode: tool.code,
    toolType: tool.type,
    days,
    takenAt: outAt,
    dueAt,
    returnedAt: inAt,
    minutes: minutesBetween(outAt, inAt ?? now),
    running: !inAt,
    late: (inAt ?? now) > dueAt,
  }));
  const sum = (rows: { minutes: number }[]) => rows.reduce((n, r) => n + r.minutes, 0);
  return {
    memberSince: farmer?.createdAt ?? now,
    machineMinutes: sum(machines),
    toolMinutes: sum(tools),
    machines,
    tools,
  };
}

// ---------- Price and next free slot ----------

const hoursFor = (acres: number) => Math.max(1, Math.ceil(acres));

async function ownField(farmerId: string, fieldId: string) {
  const field = await prisma.field.findFirst({ where: { id: fieldId, farmerId }, include: { farmer: { select: { groupId: true } } } });
  if (!field) throw new HttpError(404, "Field not found", { fieldId: "not your field" });
  return field;
}

/** Start looking at the farmer's time on the chosen day (6 am if none), or now if that is later. */
function fromDay(date?: string, time?: string) {
  const now = new Date();
  if (!date) return now;
  const [h, m] = (time ?? `${WORKING_HOURS.open}:00`).split(":").map(Number);
  const start = new Date(istDate(date).start.getTime() + h * HOUR + m * MINUTE);
  return start > now ? start : now;
}

/** Hours the farmer asked for (hourly machines), else one hour an acre. */
const qtyFor = (unit: string, acres: number, hours?: number) => (unit === "ACRE" ? acres : hours ?? hoursFor(acres));

export async function quote(farmerId: string, machineType: MachineType, fieldId: string, date?: string, time?: string, hours?: number) {
  const field = await ownField(farmerId, fieldId);
  const acres = Number(field.acres);
  const from = fromDay(date, time);
  const waitsForRain = machineType === "SEED_DRILL" && field.crop === "SOYBEAN" && !(await enoughRain(field.districtId));
  // The bill uses the rate of the day the machine comes, so the quote must too.
  const rateOn = (at: Date) => getRate(machineType, waitsForRain ? cropSeason(field.crop) : seasonFor(at), field.farmer.groupId);
  let price = await rateOn(from);
  const estQty = qtyFor(price.unit, acres, hours);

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
  /** How many hours the farmer needs an hourly machine for */
  hours?: number;
  /** The app language the farmer is using, for the confirmation SMS */
  lang?: string;
}

/** Free start times on one day. Empty while a soybean seed drill waits for rain: that one gets no time yet. */
export async function slots(farmerId: string, machineType: MachineType, fieldId: string, date: string, hours?: number) {
  const field = await ownField(farmerId, fieldId);
  if (machineType === "SEED_DRILL" && field.crop === "SOYBEAN" && !(await enoughRain(field.districtId))) return [];
  const { unit } = await getRate(machineType, seasonFor(istDate(date).start), field.farmer.groupId);
  return freeSlots({ machineType, date, villageId: field.villageId, estQty: qtyFor(unit, Number(field.acres), hours) });
}

export async function book(farmerId: string, { machineType, fieldId, start, hours, lang }: FarmerBookingInput) {
  const field = await ownField(farmerId, fieldId);
  const open = await prisma.booking.findFirst({
    where: { farmerId, fieldId, machineType, status: { in: ["REQUESTED", "WAITING_RAIN", "CONFIRMED", "IN_PROGRESS"] } },
    select: { token: true },
  });
  if (open) throw new HttpError(409, `You already have token #${open.token} for this field and machine`, { fieldId: "already booked" });
  const farmer = await prisma.farmer.findUniqueOrThrow({ where: { id: farmerId }, select: { phone: true } });
  const { unit } = await getRate(machineType, start ? seasonFor(start) : cropSeason(field.crop), field.farmer.groupId);
  // One machine at a time on a field: a second machine at the same hour would only get in the way.
  if (start) {
    const until = new Date(start.getTime() + Math.max(1, hours ?? 2) * HOUR);
    const sameTime = await prisma.booking.findFirst({
      where: { fieldId, status: { in: ["CONFIRMED", "IN_PROGRESS"] }, start: { lt: until }, end: { gt: start } },
      select: { token: true, machineType: true },
    });
    if (sameTime) {
      throw new HttpError(409, `This field already has token #${sameTime.token} (${machineLabel[sameTime.machineType].en}) at that time. Pick another time.`, { start: "field busy" });
    }
  }
  // Bookings are recorded against a staff account; the Request shows it came from the farmer app.
  const office = (await prisma.user.findFirst({ where: { role: "MANAGER" }, select: { id: true } }))
    ?? (await prisma.user.findFirst({ where: { role: "OWNER" }, select: { id: true } }));
  if (!office) throw new HttpError(409, "The office has no manager account yet");
  // SMS go out in the language the farmer uses the app in: English, else Hindi.
  if (lang) await prisma.farmer.update({ where: { id: farmerId }, data: { language: lang === "en" ? "en" : "hi" } });
  const request = await prisma.request.create({
    data: { source: "WEB", phone: farmer.phone, farmerId, machineType, note: "Booked by the farmer in the Dharti app" },
  });
  try {
    const result = await createBooking(
      {
        lines: [{ farmerId, fieldId, estQty: unit === "HOUR" ? qtyFor(unit, Number(field.acres), hours) : undefined }],
        machineType,
        start: start ?? null,
        requestId: request.id,
      },
      office.id,
    );
    return result;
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
