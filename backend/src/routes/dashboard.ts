import { MachineType } from '@prisma/client';
import prisma from '../lib/prisma';
import { ledgerService, AppError } from './ledger.service';

export type Period = 'today' | 'week' | 'season';

function getPeriodRange(period: Period): { start: Date; end: Date; availableHoursPerMachine: number } {
  const now = new Date();
  const end = now;

  if (period === 'today') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return { start, end, availableHoursPerMachine: 10 };
  }
  if (period === 'week') {
    const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { start, end, availableHoursPerMachine: 70 };
  }
  // season (~120 days)
  const start = new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000);
  return { start, end, availableHoursPerMachine: 1200 };
}

export const dashboardService = {
  async getSummary(period: Period) {
    const { start, end, availableHoursPerMachine } = getPeriodRange(period);

    const [machines, bookings, dieselLogs, operatorPayments, ledgerEntries, farmers] =
      await Promise.all([
        prisma.machine.findMany(),
        prisma.booking.findMany({
          where: { status: 'DONE', start: { gte: start, lte: end } },
          include: { job: true },
        }),
        prisma.dieselLog.findMany({
          where: { at: { gte: start, lte: end } },
        }),
        prisma.operatorPayment.findMany({
          where: { periodFrom: { gte: start }, periodTo: { lte: end } },
        }),
        prisma.ledgerEntry.findMany({
          where: { createdAt: { gte: start, lte: end } },
        }),
        prisma.farmer.findMany({
          include: { village: true, ledgerEntries: true },
        }),
      ]);

    const perMachine = machines.map((m) => {
      const mBookings = bookings.filter((b) => b.machineId === m.id);
      let income = 0;
      let bookedHours = 0;

      for (const b of mBookings) {
        const hours =
          b.job && b.job.endMeter != null && b.job.startMeter != null
            ? Math.max(0, b.job.endMeter - b.job.startMeter)
            : b.unit === 'HOUR'
              ? b.estQty
              : 2;
        bookedHours += hours;

        const qty = b.unit === 'HOUR' ? hours : (b.job?.acresDone ?? b.estQty);
        income += Math.round(qty * b.rate);
      }

      const dieselCost = dieselLogs
        .filter((d) => d.machineId === m.id)
        .reduce((sum, d) => sum + d.amount, 0);

      const busyPct = Math.min(100, Math.round((bookedHours / availableHoursPerMachine) * 100));

      return {
        machineId: m.id,
        name: m.name,
        type: m.type,
        regNo: m.regNo,
        income,
        dieselCost,
        bookedHours: Number(bookedHours.toFixed(2)),
        busyPct,
      };
    });

    const totalIncome = perMachine.reduce((s, m) => s + m.income, 0);
    const totalDiesel = dieselLogs.reduce((s, d) => s + d.amount, 0);
    const totalOperatorPay = operatorPayments.reduce((s, p) => s + p.amount, 0);
    const runningCost = totalDiesel + totalOperatorPay;
    const profit = totalIncome - runningCost;

    const idleMachines = perMachine.filter((m) => m.bookedHours === 0);

    // Dues by village
    const villageMap = new Map<string, number>();
    let totalDues = 0;

    for (const f of farmers) {
      let charges = 0;
      let payments = 0;
      for (const e of f.ledgerEntries) {
        if (['CHARGE', 'DAMAGE', 'LATE_FEE'].includes(e.kind)) charges += e.amount;
        if (e.kind === 'PAYMENT') payments += e.amount;
      }
      const bal = Math.max(0, charges - payments);
      if (bal > 0) {
        totalDues += bal;
        const vName = f.village?.name ?? 'Unknown';
        villageMap.set(vName, (villageMap.get(vName) ?? 0) + bal);
      }
    }

    const duesByVillage = Array.from(villageMap.entries())
      .map(([village, dues]) => ({ village, dues }))
      .sort((a, b) => b.dues - a.dues);

    // Cash vs UPI vs Credit split
    let cash = 0;
    let upi = 0;
    for (const e of ledgerEntries) {
      if (e.kind === 'PAYMENT' && e.method === 'CASH') cash += e.amount;
      if (e.kind === 'PAYMENT' && e.method === 'UPI') upi += e.amount;
    }

    return {
      period,
      income: totalIncome,
      runningCost,
      profit,
      dues: totalDues,
      perMachine,
      idleMachines,
      duesByVillage,
      paymentSplit: {
        cash,
        upi,
        credit: totalDues,
      },
    };
  },

  async getLostDemand(period: Period) {
    const { start, end } = getPeriodRange(period);

    const [lostRequests, doneBookings, machines] = await Promise.all([
      prisma.request.findMany({
        where: {
          lostDemand: true,
          status: 'CLOSED',
          machineType: { not: null },
        },
      }),
      prisma.booking.findMany({
        where: { status: 'DONE', start: { gte: start, lte: end } },
        include: { job: true },
      }),
      prisma.machine.findMany(),
    ]);

    const types: MachineType[] = ['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER'];

    const items = types.map((machineType) => {
      const count = lostRequests.filter((r) => r.machineType === machineType).length;

      const typeBookings = doneBookings.filter((b) => b.machineType === machineType);
      const totalRev = typeBookings.reduce((sum, b) => {
        const hours =
          b.job && b.job.endMeter != null && b.job.startMeter != null
            ? Math.max(0, b.job.endMeter - b.job.startMeter)
            : b.estQty;
        const qty = b.unit === 'HOUR' ? hours : (b.job?.acresDone ?? b.estQty);
        return sum + Math.round(qty * b.rate);
      }, 0);

      const avgJobValue = typeBookings.length > 0 ? Math.round(totalRev / typeBookings.length) : 1500;
      const estimatedLostIncome = count * avgJobValue;

      const typeMachines = machines.filter((m) => m.type === machineType);
      const avgPurchasePrice =
        typeMachines.length > 0
          ? Math.round(typeMachines.reduce((s, m) => s + m.purchasePrice, 0) / typeMachines.length)
          : 0;
      const avgMachineProfit =
        typeMachines.length > 0 ? Math.round((totalRev * 0.6) / typeMachines.length) : 0;

      const denom = estimatedLostIncome + avgMachineProfit;
      const paybackSeasons =
        avgPurchasePrice > 0 && denom > 0 ? Number((avgPurchasePrice / denom).toFixed(2)) : null;

      return {
        machineType,
        lostRequestsCount: count,
        avgJobValue,
        estimatedLostIncome,
        avgPurchasePrice,
        paybackSeasons,
      };
    });

    return { period, items };
  },

  async getFarmerPassbook(passbookToken: string) {
    const farmer = await prisma.farmer.findUnique({
      where: { passbookToken },
      include: { village: true },
    });
    if (!farmer) throw new AppError(404, 'Passbook not found');

    const bill = await ledgerService.getBill(farmer.id);

    return {
      farmer: {
        id: farmer.id,
        name: farmer.name,
        phone: farmer.phone,
        village: farmer.village?.name ?? null,
        reliabilityScore: farmer.reliabilityScore,
      },
      khataBalance: bill.balance,
      totalBilled: bill.total,
      totalPaid: bill.paid,
      taxNote: bill.taxNote,
      bills: bill.jobs,
      toolRentals: bill.toolRentals,
      payments: bill.payments,
    };
  },
};