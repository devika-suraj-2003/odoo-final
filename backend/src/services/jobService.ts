// The operator's phone: start, stuck, end, confirm. The bill comes only from what is recorded here.
// A phone without signal sends its actions later, sometimes twice, so start, end and confirm are safe to repeat.
import { randomInt } from "node:crypto";
import { Prisma, type Job, type StuckPaidBy, type Unit } from "@prisma/client";
import { ACRES_WARNING, OTP_TRIES, PAYMENT_DAYS } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { DAY, istDate, istDay } from "../lib/time";
import type { AuthUser } from "../middleware/auth";
import { billLink, dateText, machineLabel, rupees } from "../messages/format";
import { inTransaction } from "./bookingService";
import { bookingInclude, toBooking } from "./bookingView";
import { lockRows } from "./calendar";
import { ledgerService } from "./ledgerService";
import { messageService } from "./messageService";
import { storePhoto } from "./photoService";
import { strawReaperService } from "./strawReaperService";

const jobInclude = {
  ...bookingInclude,
  farmer: { select: { name: true, phone: true, billToken: true } },
  field: {
    select: {
      name: true, acres: true, enteredValue: true, enteredUnit: true,
      village: { select: { name: true, lat: true, lng: true } },
    },
  },
  machine: { select: { name: true, engineHours: true } },
  tractor: { select: { name: true, engineHours: true } },
} satisfies Prisma.BookingInclude;
type JobRow = Prisma.BookingGetPayload<{ include: typeof jobInclude }>;

/** A Booking plus what the operator needs on the way, and the proof photos in order. */
function toOpJob(row: JobRow) {
  const { field, job } = row;
  const { lat, lng } = field.village;
  const photos = [
    { kind: "START_METER", url: job?.startMeterPhoto, at: job?.startedAt },
    { kind: "END_METER", url: job?.endMeterPhoto, at: job?.endedAt },
    { kind: "FIELD", url: job?.photoUrl, at: job?.endedAt },
  ];
  return {
    ...toBooking(row),
    fieldEnteredValue: field.enteredValue,
    fieldEnteredUnit: field.enteredUnit,
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    photos: photos.filter((p) => p.url),
  };
}

// ---------- Loading and checks ----------

async function loadJob(tx: Db, id: string, user: AuthUser) {
  const row = await tx.booking.findUnique({ where: { id }, include: jobInclude });
  if (!row) throw new HttpError(404, "Booking not found");
  if (user.role === "OPERATOR" && row.operatorId !== user.id) throw new HttpError(403, "This is another operator's job");
  return row;
}

/** Runs one action with the booking locked, so two taps on the phone cannot both go through. */
const onJob = <T>(id: string, user: AuthUser, run: (tx: Db, row: JobRow) => Promise<T>) =>
  inTransaction(async (tx) => {
    await lockRows(tx, "Booking", [id]);
    return run(tx, await loadJob(tx, id, user));
  });

/** The running job, before the farmer has confirmed it. */
function runningJob({ status, job }: JobRow) {
  if (status !== "IN_PROGRESS" || !job) throw new HttpError(409, "This job is not in progress", { status });
  return job;
}

/** The phone's time. Its clock may be wrong: never later than now, never before the step it follows. */
function happenedAt(at?: Date, after?: Date | null) {
  const time = Math.min(at?.getTime() ?? Infinity, Date.now());
  return new Date(Math.max(time, after?.getTime() ?? 0));
}

// ---------- The bill ----------

/** The hours or acres the farmer pays for. Only for a job with an end reading. */
export function billQuantity(unit: Unit, job: Pick<Job, "startMeter" | "endMeter" | "acresDone" | "stuckMinutes" | "stuckPaidBy">) {
  if (unit !== "HOUR") return job.acresDone!;
  const unpaidHours = job.stuckPaidBy === "FARMER" ? 0 : new Prisma.Decimal(job.stuckMinutes).div(60);
  return Prisma.Decimal.max(0, job.endMeter!.minus(job.startMeter).minus(unpaidHours));
}

/** Only for a job with an end reading. */
function billOf({ unit, rate, field, job }: JobRow) {
  const { startMeter, endMeter, acresDone, stuckMinutes } = job!;
  const hours = endMeter!.minus(startMeter);
  const stuckPaidBy = job!.stuckPaidBy ?? "DHARTI";
  const quantity = billQuantity(unit, job!);

  const tooFar = acresDone!.minus(field.acres).abs().gt(field.acres.times(ACRES_WARNING));
  return {
    hours,
    acres: acresDone!,
    stuckMinutes,
    stuckPaidBy,
    unit,
    rate,
    billQty: quantity.toDecimalPlaces(2),
    amount: quantity.times(rate).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber(),
    warning: tooFar ? `${acresDone} acres were entered, but the field is ${field.acres} acres` : null,
  };
}

const withBill = (row: JobRow) => ({ booking: toOpJob(row), ...billOf(row) });

function chargeNote(row: JobRow, bill: ReturnType<typeof billOf>) {
  const work = row.unit === "HOUR" ? `${bill.billQty} hours` : `${bill.billQty} acres`;
  const parts = [row.machine?.name, dateText(row.job!.startedAt!), `${work} x Rs ${row.rate}`];
  if (bill.stuckMinutes) parts.push(`stuck ${bill.stuckMinutes} min, ${bill.stuckPaidBy === "DHARTI" ? "Dharti" : "farmer"} pays`);
  return parts.join(", ");
}

// ---------- Used by the routes ----------

/** The operator's jobs for a day. A job that is still running shows up even if it began earlier. */
export async function listJobs(operatorId: string, date?: string) {
  const day = date ? istDate(date) : istDay();
  const rows = await prisma.booking.findMany({
    where: {
      operatorId,
      OR: [
        { status: "CONFIRMED", start: { gte: day.start, lt: day.end } },
        { status: "IN_PROGRESS", start: { lt: day.end } },
      ],
    },
    include: jobInclude,
    orderBy: { start: "asc" },
  });
  return rows.map(toOpJob);
}

export const getJob = async (id: string, user: AuthUser) => toOpJob(await loadJob(prisma, id, user));

export interface StartInput {
  startMeter: number;
  startMeterPhoto: string;
  at?: Date;
}

export const startJob = (id: string, input: StartInput, user: AuthUser) =>
  onJob(id, user, async (tx, row) => {
    if (row.job) return toOpJob(row); // sent twice
    if (row.status !== "CONFIRMED") throw new HttpError(409, "Only a confirmed booking can be started", { status: row.status });

    // A seed drill or reaper has no engine: the meter is on its tractor.
    const engine = row.tractor ?? row.machine;
    if (engine?.engineHours.gt(input.startMeter)) {
      throw new HttpError(400, `The last reading of ${engine.name} was ${engine.engineHours}`, {
        startMeter: `Must be at least ${engine.engineHours}`,
      });
    }

    await tx.booking.update({
      where: { id },
      data: {
        status: "IN_PROGRESS",
        job: {
          create: {
            startMeter: input.startMeter,
            startMeterPhoto: await storePhoto(input.startMeterPhoto),
            startedAt: happenedAt(input.at),
          },
        },
      },
    });
    const vars = { operatorName: row.operator?.name ?? "Dharti", machine: machineLabel[row.machineType], token: row.token };
    await messageService.create(row.farmerId, "OPERATOR_ON_WAY", vars, tx);
    return getUpdated(tx, id);
  });

const getUpdated = async (tx: Db, id: string) =>
  toOpJob(await tx.booking.findUniqueOrThrow({ where: { id }, include: jobInclude }));

export const startStuck = (id: string, at: Date | undefined, user: AuthUser) =>
  onJob(id, user, async (tx, row) => {
    const job = runningJob(row);
    if (job.endedAt) throw new HttpError(409, "This job has already ended");
    if (job.stuckStartedAt) throw new HttpError(409, "The stuck timer is already running");
    await tx.job.update({ where: { id: job.id }, data: { stuckStartedAt: happenedAt(at, job.startedAt) } });
    return getUpdated(tx, id);
  });

export interface StuckStopInput {
  stuckReason: string;
  /** Counts for all the stuck time of the job. Left out, it stays as it was. */
  stuckPaidBy?: StuckPaidBy;
  at?: Date;
}

export const stopStuck = (id: string, { stuckReason, stuckPaidBy, at }: StuckStopInput, user: AuthUser) =>
  onJob(id, user, async (tx, row) => {
    const job = runningJob(row);
    if (!job.stuckStartedAt) throw new HttpError(409, "The stuck timer is not running");
    const stopped = happenedAt(at, job.stuckStartedAt);
    const minutes = Math.round((stopped.getTime() - job.stuckStartedAt.getTime()) / 60_000);
    const reasons = new Set([...(job.stuckReason?.split("; ") ?? []), stuckReason]);
    await tx.job.update({
      where: { id: job.id },
      data: {
        stuckStartedAt: null,
        stuckMinutes: job.stuckMinutes + minutes,
        stuckReason: [...reasons].join("; "),
        stuckPaidBy,
      },
    });
    return getUpdated(tx, id);
  });

/** The manager's decision. Possible until the bill is made. */
export const setStuckPaidBy = (id: string, stuckPaidBy: StuckPaidBy, user: AuthUser) =>
  onJob(id, user, async (tx, row) => {
    if (!row.job) throw new HttpError(404, "This job has not started yet");
    if (row.job.confirmedAt) throw new HttpError(409, "This job is already billed");
    await tx.job.update({ where: { id: row.job.id }, data: { stuckPaidBy } });
    return toBooking(await tx.booking.findUniqueOrThrow({ where: { id }, include: bookingInclude }));
  });

export interface EndInput {
  endMeter: number;
  acresDone: number;
  endMeterPhoto?: string | null;
  photoUrl: string;
  at?: Date;
}

/** Saves the readings and sends the farmer a code. Other readings than before count as a correction. */
export const endJob = (id: string, input: EndInput, user: AuthUser) =>
  onJob(id, user, async (tx, row) => {
    if (row.job?.confirmedAt) return withBill(row); // sent twice
    const job = runningJob(row);
    if (job.endedAt && job.endMeter?.equals(input.endMeter) && job.acresDone?.equals(input.acresDone)) return withBill(row);
    if (job.stuckStartedAt) throw new HttpError(409, "Stop the stuck timer first");
    if (job.startMeter.gte(input.endMeter)) {
      throw new HttpError(400, "The end reading must be above the start reading", { endMeter: `Must be above ${job.startMeter}` });
    }

    // Wrong tries are not reset here, or ending again and again would allow endless guessing.
    const otp = String(randomInt(1000, 10_000));
    await tx.job.update({
      where: { id: job.id },
      data: {
        endMeter: input.endMeter,
        acresDone: input.acresDone,
        endMeterPhoto: input.endMeterPhoto ? await storePhoto(input.endMeterPhoto) : undefined,
        photoUrl: await storePhoto(input.photoUrl),
        endedAt: happenedAt(input.at, job.startedAt),
        otp,
      },
    });
    await messageService.create(row.farmerId, "JOB_OTP", { otp }, tx);
    return withBill(await tx.booking.findUniqueOrThrow({ where: { id }, include: jobInclude }));
  });

export interface ConfirmInput {
  confirmMethod: "OTP" | "ON_SCREEN";
  otp?: string;
  confirmedByName?: string;
  at?: Date;
}

const lockedError = () =>
  new HttpError(423, "Too many wrong codes. Use on-screen confirm.", { otp: "locked", attemptsLeft: 0 });

/** Returns the error instead of throwing it: the wrong try has to be saved, and a throw would undo that. */
async function checkOtp(tx: Db, jobId: string, otp?: string) {
  const job = await tx.job.findUniqueOrThrow({ where: { id: jobId }, select: { otp: true, otpAttempts: true } });
  if (job.otpAttempts >= OTP_TRIES) return lockedError();
  if (job.otp === otp) return null;
  const { otpAttempts } = await tx.job.update({ where: { id: jobId }, data: { otpAttempts: { increment: 1 } } });
  const attemptsLeft = OTP_TRIES - otpAttempts;
  if (!attemptsLeft) return lockedError();
  return new HttpError(400, "Wrong code. Ask the farmer to read it again.", { otp: "wrong", attemptsLeft });
}

/** The farmer agrees: bill, engine hours, DONE and the message are saved together or not at all. */
export async function confirmJob(id: string, input: ConfirmInput, user: AuthUser) {
  const result = await onJob(id, user, async (tx, row) => {
    if (row.job?.confirmedAt) return withBill(row); // sent twice: the bill exists already
    const job = runningJob(row);
    if (!job.endedAt) throw new HttpError(409, "End the job first");
    if (input.confirmMethod === "OTP") {
      const problem = await checkOtp(tx, job.id, input.otp);
      if (problem) return problem;
    }

    const saved = await tx.job.update({
      where: { id: job.id },
      data: {
        confirmMethod: input.confirmMethod,
        confirmedByName: input.confirmMethod === "ON_SCREEN" ? input.confirmedByName : null,
        confirmedAt: happenedAt(input.at, job.endedAt),
        otp: null,
      },
    });
    await tx.booking.update({ where: { id }, data: { status: "DONE" } });

    const bill = billOf(row);
    // Nothing to charge when Dharti pays for a job that was stuck the whole time.
    if (bill.amount > 0) {
      const dueDate = new Date(saved.confirmedAt!.getTime() + PAYMENT_DAYS * DAY);
      const charge = { farmerId: row.farmerId, amount: bill.amount, note: chargeNote(row, bill), dueDate };
      await ledgerService.charge({ ...charge, refType: "Job", refId: job.id }, tx);
    }
    // The meter was read on the engine. A diesel fill during the job may have moved it already, so never add to it.
    const engineId = row.tractorId ?? row.machineId;
    if (engineId) {
      const engineHours = job.endMeter!;
      await tx.machine.updateMany({ where: { id: engineId, engineHours: { lt: engineHours } }, data: { engineHours } });
    }
    if (row.tractorId && row.machineId) {
      await tx.machine.update({ where: { id: row.machineId }, data: { engineHours: { increment: bill.hours } } });
    }
    if (row.machineType === "HARVESTER") await strawReaperService.onHarvestDone(saved, tx);

    const amount = rupees(bill.amount);
    await messageService.create(row.farmerId, "BILL_READY", { amount, link: billLink(row.farmer.billToken) }, tx);
    return withBill(await tx.booking.findUniqueOrThrow({ where: { id }, include: jobInclude }));
  });
  if (result instanceof HttpError) throw result;
  return result;
}
