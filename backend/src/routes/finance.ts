import { SubsidyStatus } from '@prisma/client';
import prisma from '../lib/prisma';
import { AppError } from './ledger.service';

const SUBSIDY_ORDER: SubsidyStatus[] = ['APPLIED', 'APPROVED', 'RECEIVED'];

export const financeService = {
  async getEmiSchedule() {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59));

    const [emis, monthBookings] = await Promise.all([
      prisma.emi.findMany({
        include: { machine: true },
        orderBy: { dueDate: 'asc' },
      }),
      prisma.booking.findMany({
        where: {
          status: 'DONE',
          machineId: { not: null },
          start: { gte: monthStart, lte: monthEnd },
        },
        include: { job: true },
      }),
    ]);

    // Calculate this month's income per machine
    const incomeByMachine = new Map<number, number>();
    for (const b of monthBookings) {
      if (!b.machineId) continue;
      const hours =
        b.job && b.job.endMeter != null && b.job.startMeter != null
          ? Math.max(0, b.job.endMeter - b.job.startMeter)
          : b.estQty;
      const qty = b.unit === 'HOUR' ? hours : (b.job?.acresDone ?? b.estQty);
      const rev = Math.round(qty * b.rate);
      incomeByMachine.set(b.machineId, (incomeByMachine.get(b.machineId) ?? 0) + rev);
    }

    const items = emis.map((e) => {
      const status = e.paidAt ? 'PAID' : e.dueDate < now ? 'OVERDUE' : 'DUE';
      const machineIncomeThisMonth = incomeByMachine.get(e.machineId) ?? 0;
      const emiCoverage =
        e.amount > 0 ? Number((machineIncomeThisMonth / e.amount).toFixed(2)) : 0;

      return {
        id: e.id,
        machineId: e.machineId,
        machineName: e.machine.name,
        regNo: e.machine.regNo,
        dueDate: e.dueDate,
        amount: e.amount,
        paidAt: e.paidAt,
        status,
        machineIncomeThisMonth,
        emiCoverage,
      };
    });

    return { items, total: items.length };
  },

  async markEmiPaid(id: number) {
    const emi = await prisma.emi.findUnique({ where: { id } });
    if (!emi) throw new AppError(404, 'EMI record not found');
    if (emi.paidAt) throw new AppError(409, 'EMI is already paid');

    return prisma.emi.update({
      where: { id },
      data: { paidAt: new Date() },
    });
  },

  async listSubsidies() {
    const claims = await prisma.subsidyClaim.findMany({
      include: { machine: true },
      orderBy: { id: 'desc' },
    });

    const items = claims.map((c) => ({
      id: c.id,
      machineId: c.machineId,
      machineName: c.machine.name,
      purchasePrice: c.machine.purchasePrice,
      amount: c.amount,
      subsidyPct: 40,
      status: c.status,
      appliedAt: c.appliedAt,
      approvedAt: c.approvedAt,
      receivedAt: c.receivedAt,
    }));

    return { items, total: items.length };
  },

  async createSubsidy(machineId: number) {
    const machine = await prisma.machine.findUnique({ where: { id: machineId } });
    if (!machine) throw new AppError(404, 'Machine not found');

    const amount = Math.round(machine.purchasePrice * 0.4);

    return prisma.subsidyClaim.create({
      data: {
        machineId,
        amount,
        status: 'APPLIED',
        appliedAt: new Date(),
      },
    });
  },

  async advanceSubsidyStatus(id: number, nextStatus: SubsidyStatus) {
    const claim = await prisma.subsidyClaim.findUnique({ where: { id } });
    if (!claim) throw new AppError(404, 'Subsidy claim not found');

    const currentIdx = SUBSIDY_ORDER.indexOf(claim.status);
    const nextIdx = SUBSIDY_ORDER.indexOf(nextStatus);
    if (nextIdx <= currentIdx) {
      throw new AppError(400, `Cannot move subsidy from ${claim.status} to ${nextStatus}`);
    }

    const now = new Date();
    const dateUpdate =
      nextStatus === 'APPROVED'
        ? { approvedAt: now }
        : nextStatus === 'RECEIVED'
          ? { receivedAt: now }
          : {};

    return prisma.subsidyClaim.update({
      where: { id },
      data: { status: nextStatus, ...dateUpdate },
    });
  },
};