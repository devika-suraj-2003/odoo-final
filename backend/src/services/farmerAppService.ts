// The farmer's own app: log in, see prices and the next free slot, book, and follow bookings.
// Every function takes the farmer id from the login token, so a farmer only ever sees their own data.
import { randomInt } from "node:crypto";
import type { MachineType } from "@prisma/client";
import bcrypt from "bcryptjs";
import { WORKING_HOURS } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { sendOtpSms, smsConfigured } from "../lib/sms";
import { HOUR, istDate } from "../lib/time";
import { signFarmerToken } from "../middleware/farmerAuth";
import { createBooking, nextFree } from "./bookingService";
import { bookingInclude, toBooking } from "./bookingView";
import * as ledgerService from "./ledgerService";
import { cropSeason, getRate } from "./pricingService";
import { enoughRain } from "./rainService";

// ---------- Login ----------

const OTP_MINUTES = 5;
const OTP_TRIES = 5;
const RESEND_SECONDS = 30;
const otps = new Map<string, { hash: string; expires: number; tries: number; sentAt: number }>();
const NO_FARMER_HASH = bcrypt.hashSync("no such farmer", 10);

const loginFarmer = { id: true, name: true, phone: true, login: { select: { passwordHash: true } } } as const;
const notRegistered = () => new HttpError(404, "This number is not registered. Ask the Dharti office to add you.", { phone: "not registered" });

function session(farmer: { id: string; name: string; phone: string; login: { passwordHash: string } | null }) {
  return {
    token: signFarmerToken({ farmerId: farmer.id, name: farmer.name }),
    farmer: { id: farmer.id, name: farmer.name, phone: farmer.phone },
    hasPassword: Boolean(farmer.login),
  };
}

export async function requestOtp(phone: string) {
  const farmer = await prisma.farmer.findUnique({ where: { phone }, select: { id: true } });
  if (!farmer) throw notRegistered();
  const last = otps.get(phone);
  if (last && Date.now() - last.sentAt < RESEND_SECONDS * 1000) {
    throw new HttpError(429, `Wait ${RESEND_SECONDS} seconds before asking for a new code`);
  }
  const code = String(randomInt(1000, 10000));
  otps.set(phone, { hash: await bcrypt.hash(code, 8), expires: Date.now() + OTP_MINUTES * 60_000, tries: 0, sentAt: Date.now() });

  const sms = await sendOtpSms(phone, code);
  if (!sms.sent && smsConfigured()) console.warn(`OTP SMS to ${phone} failed: ${sms.reason}`);
  // Demo mode: with no SMS key the code comes back so it can be shown on screen.
  return { sent: sms.sent, demoCode: sms.sent ? undefined : code, minutes: OTP_MINUTES };
}

export async function loginWithOtp(phone: string, code: string) {
  const entry = otps.get(phone);
  if (!entry || entry.expires < Date.now()) throw new HttpError(401, "The code has expired. Ask for a new one.", { code: "expired" });
  entry.tries += 1;
  if (entry.tries > OTP_TRIES) {
    otps.delete(phone);
    throw new HttpError(429, "Too many wrong codes. Ask for a new one.", { code: "too many tries" });
  }
  if (!(await bcrypt.compare(code, entry.hash))) throw new HttpError(401, "Wrong code", { code: "wrong" });
  otps.delete(phone);

  const farmer = await prisma.farmer.findUnique({ where: { phone }, select: loginFarmer });
  if (!farmer) throw notRegistered();
  return session(farmer);
}

export async function loginWithPassword(phone: string, password: string) {
  const farmer = await prisma.farmer.findUnique({ where: { phone }, select: loginFarmer });
  const ok = await bcrypt.compare(password, farmer?.login?.passwordHash ?? NO_FARMER_HASH);
  if (!farmer) throw notRegistered();
  if (!farmer.login) throw new HttpError(401, "No password yet. Log in with an OTP and set one.", { password: "not set" });
  if (!ok) throw new HttpError(401, "Wrong phone or password", { password: "wrong" });
  return session(farmer);
}

// ---------- Sign-up: farmers only. Staff accounts are fixed and are never created from a public form ----------

/** Villages a new farmer can pick, one per name */
export async function villages() {
  const rows = await prisma.village.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  const seen = new Set<string>();
  return rows.filter((v) => (seen.has(v.name) ? false : (seen.add(v.name), true)));
}

export type FarmerSignUp = { name: string; phone: string; villageId: string; password: string; acres: number; crop: "SOYBEAN" | "WHEAT" | "OTHER"; cropName?: string };

export async function register({ name, phone, villageId, password, acres, crop, cropName }: FarmerSignUp) {
  const existing = await prisma.farmer.findUnique({ where: { phone }, select: { id: true } });
  if (existing) throw new HttpError(409, "This number is already registered. Log in, or use an SMS code if you forgot the password.", { phone: "duplicate" });
  const village = await prisma.village.findUnique({ where: { id: villageId }, select: { id: true, districtId: true } });
  if (!village) throw new HttpError(400, "Pick your village from the list", { villageId: "unknown" });
  const passwordHash = await bcrypt.hash(password, 10);
  const farmer = await prisma.farmer.create({
    data: {
      name,
      phone,
      villageId: village.id,
      login: { create: { passwordHash } },
      // A first field, so the farmer can book straight away
      fields: { create: { name: "My field", villageId: village.id, districtId: village.districtId, acres, enteredValue: acres, enteredUnit: "ACRE", crop, cropName: crop === "OTHER" ? cropName : null } },
    },
    select: loginFarmer,
  });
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
  const season = cropSeason(field.crop);
  const { rate, unit, source } = await getRate(machineType, season, field.farmer.groupId);
  const estQty = unit === "ACRE" ? acres : hoursFor(acres);
  const groupRate = source === "GROUP";

  const waitsForRain = machineType === "SEED_DRILL" && field.crop === "SOYBEAN" && !(await enoughRain(field.districtId));
  let slot = null;
  let noSlot: string | null = null;
  if (!waitsForRain) {
    try {
      slot = await nextFree({ machineType, from: fromDay(date), villageId: field.villageId, estQty });
    } catch (err) {
      if (!(err instanceof HttpError) || err.status !== 404) throw err;
      noSlot = err.message;
    }
  }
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
  const { unit } = await getRate(machineType, cropSeason(field.crop), field.farmer.groupId);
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
  return rows.map(toBooking);
}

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
