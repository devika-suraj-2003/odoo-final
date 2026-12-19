import { Prisma, LedgerKind, PaymentMethod } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { messageService } from './message.service';
import { reliabilityService } from './reliability.service';

const CHARGE_KINDS: LedgerKind[] = ['CHARGE', 'DAMAGE', 'LATE_FEE'];
const PAYMENT_KINDS: LedgerKind[] = ['PAYMENT'];

export class AppError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const ledgerService = {
  async balance(farmerId: string, tx: Prisma.TransactionClient = prisma): Promise<number> {
    const entries = await tx.ledgerEntry.findMany({
      where: { farmerId },
      select: { kind: true, amount: true },
    });

    let charges = 0;
    let payments = 0;
    for (const e of entries) {
      if (CHARGE_KINDS.includes(e.kind)) charges += e.amount;
      if (PAYMENT_KINDS.includes(e.kind)) payments += e.amount;
    }
    return charges - payments;
  },

  async charge(
    data: {
      farmerId: string;
      amount: number;
      kind?: 'CHARGE' | 'DAMAGE' | 'LATE_FEE';
      refType?: string;
      refId?: string;
      dueDate?: Date;
      note?: string;
    },
    tx: Prisma.TransactionClient = prisma
  ) {
    if (!Number.isInteger(data.amount) || data.amount <= 0) {
      throw new AppError(400, 'Amount must be a positive integer in rupees');
    }

    return tx.ledgerEntry.create({
      data: {
        farmerId: data.farmerId,
        kind: data.kind ?? 'CHARGE',
        amount: data.amount,
        refType: data.refType ?? null,
        refId: data.refId ?? null,
        dueDate: data.dueDate ?? null,
        note: data.note ?? null,
      },
    });
  },

  async payment(input: {
    farmerId: string;
    amount: number;
    method: PaymentMethod;
    expectedMandiDate?: string;
    note?: string;
  }) {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new AppError(400, 'Payment amount must be a positive integer in rupees');
    }

    return prisma.$transaction(async (tx) => {
      const farmer = await tx.farmer.findUnique({ where: { id: input.farmerId } });
      if (!farmer) throw new AppError(404, 'Farmer not found');

      const currentBalance = await this.balance(input.farmerId, tx);

      if (input.method === 'AFTER_MANDI') {
        if (!input.expectedMandiDate) {
          throw new AppError(400, 'expectedMandiDate is required for AFTER_MANDI');
        }
        const dueDate = new Date(input.expectedMandiDate);

        await tx.ledgerEntry.updateMany({
          where: {
            farmerId: input.farmerId,
            kind: { in: CHARGE_KINDS },
            dueDate: null,
          },
          data: { dueDate },
        });

        const existingReminder = await tx.reminder.findFirst({
          where: { farmerId: input.farmerId },
        });
        if (existingReminder) {
          await tx.reminder.update({
            where: { id: existingReminder.id },
            data: { nextDate: dueDate },
          });
        } else {
          await tx.reminder.create({
            data: { farmerId: input.farmerId, nextDate: dueDate, count: 0 },
          });
        }

        return {
          status: 'DEFERRED_TO_MANDI',
          dueDate,
          balance: currentBalance,
        };
      }

      if (input.amount > currentBalance) {
        throw new AppError(400, 'Payment cannot exceed current balance', {
          currentBalance,
          attempted: input.amount,
        });
      }

      const entry = await tx.ledgerEntry.create({
        data: {
          farmerId: input.farmerId,
          kind: 'PAYMENT',
          amount: input.amount,
          method: input.method,
          refType: 'PAYMENT',
          note: input.note ?? `Payment via ${input.method}`,
        },
      });

      const newBalance = currentBalance - input.amount;

      if (newBalance === 0) {
        await tx.reminder.deleteMany({ where: { farmerId: input.farmerId } });
      }

      const reliability = await reliabilityService.recompute(input.farmerId, tx);

      return { entry, balance: newBalance, reliability };
    });
  },

  async getBill(farmerId: string) {
    const farmer = await prisma.farmer.findUnique({
      where: { id: farmerId },
      include: { village: true },
    });
    if (!farmer) throw new AppError(404, 'Farmer not found');

    const [entries, bookings, toolRentals] = await Promise.all([
      prisma.ledgerEntry.findMany({
        where: { farmerId },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.booking.findMany({
        where: { farmerId, status: 'DONE' },
        include: { machine: true, job: true },
        orderBy: { start: 'asc' },
      }),
      prisma.toolRental.findMany({
        where: { farmerId },
        include: { tool: true },
        orderBy: { outAt: 'asc' },
      }),
    ]);

    const jobs = bookings.map((b) => {
      const hours =
        b.job && b.job.endMeter != null
          ? Number((Number(b.job.endMeter) - Number(b.job.startMeter)).toFixed(2))
          : null;
      const qty =
        b.unit === 'HOUR'
          ? (hours ?? Number(b.estQty))
          : (b.job?.acresDone != null ? Number(b.job.acresDone) : Number(b.estQty));
      const amount = Math.round(qty * b.rate);
      return {
        bookingId: b.id,
        date: b.start,
        machine: b.machine?.name ?? b.machineType,
        unit: b.unit,
        quantity: qty,
        rate: b.rate,
        amount,
      };
    });

    const lateFees = entries.filter((e) => e.kind === 'LATE_FEE');
    const damages = entries.filter((e) => e.kind === 'DAMAGE');
    const payments = entries.filter((e) => e.kind === 'PAYMENT');

    const total = entries
      .filter((e) => CHARGE_KINDS.includes(e.kind))
      .reduce((sum, e) => sum + e.amount, 0);
    const paid = payments.reduce((sum, e) => sum + e.amount, 0);

    return {
      farmer: {
        id: farmer.id,
        name: farmer.name,
        phone: farmer.phone,
        village: farmer.village?.name ?? null,
      },
      jobs,
      toolRentals: toolRentals.map((r) => ({
        rentalId: r.id,
        toolCode: r.tool.code,
        type: r.tool.type,
        days: r.days,
        rent: r.rent,
        lateFee: r.lateFee,
        damage: r.damage,
        refund: r.refund,
      })),
      lateFees,
      damages,
      payments,
      taxNote: 'Machine hire - GST not applicable',
      total,
      paid,
      balance: total - paid,
    };
  },

  async getPublicBillByToken(token: string) {
    const farmer = await prisma.farmer.findUnique({
      where: { billToken: token },
      select: { id: true },
    });
    if (!farmer) throw new AppError(404, 'Bill not found');
    return this.getBill(farmer.id);
  },

  async getKhata(villageId?: string) {
    const farmers = await prisma.farmer.findMany({
      where: villageId ? { villageId } : undefined,
      include: {
        village: true,
        ledgerEntries: true,
      },
    });

    const items = farmers
      .map((f) => {
        let charges = 0;
        let payments = 0;
        let oldestDue: Date | null = null;

        for (const e of f.ledgerEntries) {
          if (CHARGE_KINDS.includes(e.kind)) {
            charges += e.amount;
            if (e.dueDate && (!oldestDue || e.dueDate < oldestDue)) {
              oldestDue = e.dueDate;
            }
          }
          if (PAYMENT_KINDS.includes(e.kind)) payments += e.amount;
        }

        const balance = charges - payments;
        return {
          farmerId: f.id,
          name: f.name,
          phone: f.phone,
          villageId: f.villageId,
          village: f.village?.name ?? null,
          reliabilityScore: f.reliabilityScore,
          reliabilityReason: f.reliabilityReason,
          balance,
          oldestDue,
        };
      })
      .filter((row) => row.balance > 0)
      .sort((a, b) => b.balance - a.balance);

    return { items, total: items.length };
  },

  async getReminders() {
    const now = new Date();
    const reminders = await prisma.reminder.findMany({
      where: { nextDate: { lte: now } },
      include: { farmer: { include: { village: true } } },
      orderBy: { nextDate: 'asc' },
    });

    const items = await Promise.all(
      reminders.map(async (r) => ({
        id: r.id,
        farmerId: r.farmerId,
        farmerName: r.farmer.name,
        phone: r.farmer.phone,
        village: r.farmer.village?.name ?? null,
        balance: await this.balance(r.farmerId),
        nextDate: r.nextDate,
        lastSentAt: r.lastSentAt,
        count: r.count,
      }))
    );

    const active = items.filter((i) => i.balance > 0);
    return { items: active, total: active.length };
  },

  async sendReminder(farmerId: string) {
    const balance = await this.balance(farmerId);
    if (balance <= 0) {
      throw new AppError(400, 'Farmer has no pending balance');
    }

    const now = new Date();
    const nextDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const existing = await prisma.reminder.findFirst({ where: { farmerId } });
    const reminder = existing
      ? await prisma.reminder.update({
          where: { id: existing.id },
          data: { nextDate, lastSentAt: now, count: { increment: 1 } },
        })
      : await prisma.reminder.create({
          data: { farmerId, nextDate, lastSentAt: now, count: 1 },
        });

    await messageService.create(farmerId, 'PAYMENT_REMINDER', { amount: balance });

    return { reminder, balance, messageSent: true };
  },
};