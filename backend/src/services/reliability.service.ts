import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

export const reliabilityService = {
  async recompute(farmerId: string, tx: Prisma.TransactionClient = prisma) {
    const now = new Date();
    const [rentals, entries, bookings] = await Promise.all([
      tx.toolRental.findMany({ where: { farmerId } }),
      tx.ledgerEntry.findMany({ where: { farmerId } }),
      tx.booking.findMany({ where: { farmerId } }),
    ]);

    let score = 100;
    const reasons: string[] = [];

    const lateReturns = rentals.filter((r) => r.lateDays > 0).length;
    if (lateReturns > 0) {
      score -= lateReturns * 5;
      reasons.push(`${lateReturns} late tool return(s)`);
    }

    const damagedReturns = rentals.filter((r) => r.damage > 0).length;
    if (damagedReturns > 0) {
      score -= damagedReturns * 15;
      reasons.push(`${damagedReturns} damaged tool(s)`);
    }

    let charges = 0;
    let payments = 0;
    let hasOverdue = false;
    for (const e of entries) {
      if (e.kind === 'CHARGE' || e.kind === 'DAMAGE' || e.kind === 'LATE_FEE') {
        charges += e.amount;
        if (e.dueDate && e.dueDate < now) hasOverdue = true;
      }
      if (e.kind === 'PAYMENT') payments += e.amount;
    }
    if (charges - payments > 0 && hasOverdue) {
      score -= 10;
      reasons.push('Overdue balance');
    }

    const cancelled = bookings.filter((b) => b.status === 'CANCELLED').length;
    if (cancelled > 0) {
      score -= cancelled * 5;
      reasons.push(`${cancelled} cancelled booking(s)`);
    }

    score = Math.max(0, Math.min(100, score));
    const reason = reasons.length > 0 ? reasons.join(', ') : 'Good standing';

    await tx.farmer.update({
      where: { id: farmerId },
      data: {
        reliabilityScore: score,
        reliabilityReason: reason,
      },
    });

    return { reliabilityScore: score, reliabilityReason: reason };
  },
};