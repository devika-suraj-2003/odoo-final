// Owner: Gautham. Small tools: Rs 300 a day against a fixed Rs 1,000 deposit.
import type { Prisma, ToolRental, ToolType } from "@prisma/client";
import { TOOL_DEPOSIT, TOOL_RATE } from "../lib/config";
import { HttpError, orConflict } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { DAY, istDay } from "../lib/time";
import { dateText, rupees } from "../messages/format";
import { lockRows } from "./calendar";
import { ledgerService, lockFarmer } from "./ledgerService";
import { messageService } from "./messageService";
import { reliabilityService } from "./reliability.service";

const toolSelect = { id: true, code: true, type: true, status: true } satisfies Prisma.ToolSelect;

export const rentalInclude = {
  tool: { select: { code: true } },
  farmer: { select: { name: true, phone: true } },
} satisfies Prisma.ToolRentalInclude;
type RentalRow = Prisma.ToolRentalGetPayload<{ include: typeof rentalInclude }>;

/** Whole days after the due date, counted up to now while the tool is still out. */
export const lateDays = ({ dueAt, inAt }: Pick<ToolRental, "dueAt" | "inAt">) =>
  Math.max(0, Math.floor(((inAt ?? new Date()).getTime() - dueAt.getTime()) / DAY));

/** The rental shape from API.md. */
export function toRental({ tool, farmer, createdAt: _createdAt, ...rental }: RentalRow) {
  return { ...rental, toolCode: tool.code, farmerName: farmer.name, farmerPhone: farmer.phone, lateDays: lateDays(rental) };
}

/** Rentals that are past their due date and not back yet. */
export const overdueWhere = () => ({ inAt: null, dueAt: { lt: new Date() } }) satisfies Prisma.ToolRentalWhereInput;

export async function listTools() {
  const [tools, rentals] = await Promise.all([
    prisma.tool.findMany({ select: toolSelect, orderBy: { code: "asc" } }),
    prisma.toolRental.findMany({ where: { inAt: null }, include: rentalInclude, orderBy: { dueAt: "asc" } }),
  ]);
  return { tools, rentals: rentals.map(toRental) };
}

export async function listOverdue() {
  const rows = await prisma.toolRental.findMany({ where: overdueWhere(), include: rentalInclude, orderBy: { dueAt: "asc" } });
  return rows.map(toRental);
}

export const createTool = (data: { code: string; type: ToolType }) =>
  orConflict(
    prisma.tool.create({ data, select: toolSelect }),
    new HttpError(409, "A tool with this code already exists", { code: "duplicate" }),
  );

/** A repaired tool goes back to the store. */
export async function putBackInStore(id: string) {
  // Part of the update, so a tool that is being rented out right now cannot be overwritten.
  const { count } = await prisma.tool.updateMany({ where: { id, status: { not: "OUT" } }, data: { status: "IN_STORE" } });
  const tool = await prisma.tool.findUnique({ where: { id }, select: toolSelect });
  if (!tool) throw new HttpError(404, "Tool not found");
  if (!count) throw new HttpError(409, `${tool.code} is still with a farmer`, { status: tool.status });
  return tool;
}

export interface CheckoutInput {
  toolId: string;
  farmerId: string;
  days: number;
  outCondition: string;
  outPhoto: string;
}

export const checkout = (input: CheckoutInput) =>
  prisma.$transaction(async (tx) => {
    const { toolId, farmerId, days } = input;
    await lockFarmer(farmerId, tx);
    const tool = await tx.tool.findUnique({ where: { id: toolId } });
    if (!tool) throw new HttpError(404, "Tool not found");

    const overdue = await tx.toolRental.findFirst({ where: { farmerId, ...overdueWhere() }, include: rentalInclude });
    if (overdue) {
      throw new HttpError(409, `${overdue.farmer.name} must return ${overdue.tool.code} first`, { farmerId: "overdue tool" });
    }
    // Part of the update, so two checkouts at once cannot both take the tool.
    const { count } = await tx.tool.updateMany({ where: { id: toolId, status: "IN_STORE" }, data: { status: "OUT" } });
    if (!count) throw new HttpError(409, `${tool.code} is not in the store`, { toolId: "not in store" });

    const outAt = new Date();
    const dueAt = new Date(outAt.getTime() + days * DAY);
    const rental = await tx.toolRental.create({
      data: { ...input, outAt, dueAt, deposit: TOOL_DEPOSIT, rent: days * TOOL_RATE },
      include: rentalInclude,
    });
    const ref = { farmerId, refType: "ToolRental", refId: rental.id } as const;
    await tx.ledgerEntry.create({ data: { ...ref, kind: "DEPOSIT", amount: TOOL_DEPOSIT, note: `${tool.code}, deposit` } });
    const note = `${tool.code}, ${days} days x Rs ${TOOL_RATE}`;
    await ledgerService.charge({ ...ref, amount: rental.rent, note }, tx);
    return toRental(rental);
  });

export interface ReturnInput {
  inCondition: string;
  inPhoto?: string;
  damage: number;
}

/** Only damage comes out of the deposit. Rent was charged at checkout, and the late fee is its own line in the khata. */
export const giveBack = (rentalId: string, { inCondition, inPhoto, damage }: ReturnInput) =>
  prisma.$transaction(async (tx) => {
    await lockRows(tx, "ToolRental", [rentalId]);
    const rental = await tx.toolRental.findUnique({ where: { id: rentalId }, include: { tool: true } });
    if (!rental) throw new HttpError(404, "Rental not found");
    if (rental.inAt) throw new HttpError(409, "This tool is already returned", { inAt: rental.inAt });

    const { farmerId, tool, days, rent } = rental;
    const inAt = new Date();
    const late = lateDays({ dueAt: rental.dueAt, inAt });
    const lateFee = late * TOOL_RATE;
    const kept = Math.min(damage, TOOL_DEPOSIT);
    const refund = TOOL_DEPOSIT - kept;
    const extraDamage = damage - kept;

    await tx.toolRental.update({
      where: { id: rentalId },
      data: { inAt, inCondition, inPhoto, lateDays: late, lateFee, damage, refund },
    });
    await tx.tool.update({ where: { id: tool.id }, data: { status: damage > 0 ? "DAMAGED" : "IN_STORE" } });

    const ref = { farmerId, refType: "ToolRental", refId: rentalId } as const;
    const note = (text: string) => `${tool.code}, ${text}`;
    if (lateFee) {
      const line = note(`${late} days late x Rs ${TOOL_RATE}`);
      await ledgerService.charge({ ...ref, kind: "LATE_FEE", amount: lateFee, note: line }, tx);
    }
    if (kept) {
      await tx.ledgerEntry.create({ data: { ...ref, kind: "DAMAGE", amount: kept, note: note("damage from the deposit") } });
    }
    if (extraDamage) await ledgerService.charge({ ...ref, amount: extraDamage, note: note("damage above the deposit") }, tx);
    if (refund) await tx.ledgerEntry.create({ data: { ...ref, kind: "REFUND", amount: refund, note: note("deposit returned") } });

    await reliabilityService.recompute(farmerId, tx);
    await messageService.create(farmerId, "DEPOSIT_REFUND", { tool: tool.code, amount: rupees(refund) }, tx);
    return { days, lateDays: late, rent, lateFee, damage, refund, extraDamage };
  });

/** Skips tools that are back or not late, and farmers who were told about this tool today. */
export const remindOverdue = (rentalIds: string[]) =>
  prisma.$transaction(
    async (tx) => {
      const ids = [...new Set(rentalIds)];
      await lockRows(tx, "ToolRental", ids);
      const rentals = await tx.toolRental.findMany({ where: { id: { in: ids } }, include: rentalInclude });
      if (rentals.length < ids.length) throw new HttpError(404, "Rental not found", { rentalIds: "not found" });

      let sent = 0;
      for (const { farmerId, tool, dueAt, inAt } of rentals) {
        if (inAt || dueAt > new Date()) continue;
        const toldToday = await tx.message.findFirst({
          where: { farmerId, event: "TOOL_OVERDUE", createdAt: { gte: istDay().start }, textEn: { contains: tool.code } },
        });
        if (toldToday) continue;
        const days = Math.max(1, lateDays({ dueAt, inAt }));
        await messageService.create(farmerId, "TOOL_OVERDUE", { tool: tool.code, days }, tx);
        sent++;
      }
      return { sent, skipped: ids.length - sent };
    },
    { timeout: 30_000 },
  );

/** Tells each farmer once, the day before, that a rented tool is due back. Runs on a timer in the server. */
export async function remindDueTomorrow() {
  const tomorrow = istDay(new Date(Date.now() + DAY));
  const rentals = await prisma.toolRental.findMany({
    where: { inAt: null, dueAt: { gte: tomorrow.start, lt: tomorrow.end } },
    include: { tool: { select: { code: true } } },
  });
  let sent = 0;
  for (const { farmerId, tool, dueAt } of rentals) {
    const told = await prisma.message.findFirst({
      where: { farmerId, event: "TOOL_DUE_TOMORROW", createdAt: { gte: new Date(Date.now() - 2 * DAY) }, textEn: { contains: tool.code } },
    });
    if (told) continue;
    await messageService.create(farmerId, "TOOL_DUE_TOMORROW", { tool: tool.code, date: dateText(dueAt) });
    sent++;
  }
  return sent;
}
