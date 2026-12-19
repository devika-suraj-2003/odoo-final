import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/errors';
import { ledgerService } from './ledgerService';

export const dashboardService = {
  async getOwnerDashboard() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const next7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [
      machines,
      tools,
      openBreakdowns,
      ledgerEntries,
      dieselLogs,
      unpaidEmis,
      upcomingEmis,
      unpaidPayroll,
      subsidies,
      activeBookings,
      lostDemandCount,
    ] = await Promise.all([
      prisma.machine.findMany(),
      prisma.tool.findMany(),
      prisma.breakdown.count({ where: { status: 'OPEN' } }),
      prisma.ledgerEntry.findMany(),
      prisma.dieselLog.findMany({ where: { at: { gte: startOfMonth } } }),
      prisma.emi.findMany({ where: { paidAt: null } }),
      prisma.emi.findMany({
        where: { paidAt: null, dueDate: { lte: next7Days } },
        include: { machine: { select: { id: true, name: true } } },
        orderBy: { dueDate: 'asc' },
      }),
      prisma.operatorPayment.findMany({ where: { paidAt: null } }),
      prisma.subsidyClaim.findMany(),
      prisma.booking.count({
        where: { status: { in: ['CONFIRMED', 'IN_PROGRESS'] } },
      }),
      prisma.request.count({ where: { lostDemand: true } }),
    ]);

    let totalBilled = 0;
    let totalCollected = 0;
    let collectedThisMonth = 0;

    for (const e of ledgerEntries) {
      if (e.kind === 'CHARGE' || e.kind === 'LATE_FEE') {
        totalBilled += e.amount;
      }
      if (e.kind === 'PAYMENT') {
        totalCollected += e.amount;
        if (e.createdAt >= startOfMonth) {
          collectedThisMonth += e.amount;
        }
      }
    }

    const totalReceivables = Math.max(0, totalBilled - totalCollected);
    const dieselSpendThisMonth = dieselLogs.reduce((sum, d) => sum + d.amount, 0);
    const unpaidEmiTotal = unpaidEmis.reduce((sum, e) => sum + e.amount, 0);
    const unpaidPayrollTotal = unpaidPayroll.reduce((sum, p) => sum + p.amount, 0);

    const subsidyPending = subsidies
      .filter((s) => s.status !== 'RECEIVED')
      .reduce((sum, s) => sum + s.amount, 0);
    const subsidyReceived = subsidies
      .filter((s) => s.status === 'RECEIVED')
      .reduce((sum, s) => sum + s.amount, 0);

    const fleetSummary = {
      total: machines.length,
      available: machines.filter((m) => m.status === 'AVAILABLE').length,
      busy: machines.filter((m) => m.status === 'BUSY').length,
      broken: machines.filter((m) => m.status === 'BROKEN').length,
      service: machines.filter((m) => m.status === 'SERVICE').length,
      serviceDueSoon: machines.filter((m) => {
        const remaining =
          Number(m.lastServiceAtHours) + m.serviceIntervalHours - Number(m.engineHours);
        return remaining <= 25;
      }).length,
    };

    const toolsSummary = {
      total: tools.length,
      inStore: tools.filter((t) => t.status === 'IN_STORE').length,
      out: tools.filter((t) => t.status === 'OUT').length,
      damaged: tools.filter((t) => t.status === 'DAMAGED').length,
    };

    return {
      money: {
        totalBilled,
        totalCollected,
        collectedThisMonth,
        totalReceivables,
        dieselSpendThisMonth,
        unpaidEmiTotal,
        unpaidPayrollTotal,
        subsidyPending,
        subsidyReceived,
      },
      operations: {
        activeBookings,
        openBreakdowns,
        lostDemandCount,
      },
      fleet: fleetSummary,
      tools: toolsSummary,
      upcomingEmis,
    };
  },

  async getLostDemand() {
    const requests = await prisma.request.findMany({
      where: { lostDemand: true },
      include: {
        farmer: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const byMachineType: Record<string, number> = {};
    for (const r of requests) {
      const key = r.machineType ?? 'UNSPECIFIED';
      byMachineType[key] = (byMachineType[key] ?? 0) + 1;
    }

    return {
      items: requests,
      total: requests.length,
      byMachineType,
    };
  },

  async getPublicPassbook(passbookToken: string) {
    const farmer = await prisma.farmer.findUnique({
      where: { passbookToken },
      include: {
        village: true,
        fields: true,
      },
    });
    if (!farmer) throw new HttpError(404, 'Passbook not found');

    const [balance, bookings, toolRentals, ledgerEntries] = await Promise.all([
      ledgerService.balance(farmer.id),
      prisma.booking.findMany({
        where: { farmerId: farmer.id },
        include: {
          machine: { select: { name: true, type: true } },
          field: { select: { name: true, acres: true, crop: true } },
          job: { select: { startMeter: true, endMeter: true, acresDone: true, endedAt: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.toolRental.findMany({
        where: { farmerId: farmer.id },
        include: { tool: { select: { code: true, type: true } } },
        orderBy: { outAt: 'desc' },
      }),
      prisma.ledgerEntry.findMany({
        where: { farmerId: farmer.id },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      farmer: {
        name: farmer.name,
        phone: farmer.phone,
        village: farmer.village?.name ?? null,
        language: farmer.language,
        reliabilityScore: farmer.reliabilityScore,
        reliabilityReason: farmer.reliabilityReason,
        billToken: farmer.billToken,
      },
      balance,
      fields: farmer.fields.map((f) => ({
        id: f.id,
        name: f.name,
        acres: Number(f.acres),
        crop: f.crop,
      })),
      bookings: bookings.map((b) => ({
        id: b.id,
        token: b.token,
        season: b.season,
        machineType: b.machineType,
        machineName: b.machine?.name ?? null,
        fieldName: b.field.name,
        crop: b.crop,
        status: b.status,
        start: b.start,
        unit: b.unit,
        rate: b.rate,
        estQty: Number(b.estQty),
        actualHours:
          b.job && b.job.endMeter != null
            ? Number((Number(b.job.endMeter) - Number(b.job.startMeter)).toFixed(2))
            : null,
        acresDone: b.job?.acresDone != null ? Number(b.job.acresDone) : null,
      })),
      toolRentals,
      ledgerEntries,
    };
  },
};