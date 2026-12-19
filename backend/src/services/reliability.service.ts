import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma';

export const reliabilityService = {
  async recompute(farmerId: number, tx: Prisma.TransactionClient = prisma) {
    const [rentals, payments, charges] = await Promise.all([
      tx.toolRental.findMany({
        where: { farmerId, inAt: { not: null } },
        select: { lateDays: true },
      }),
      tx.ledgerEntry.findMany({
        where: { farmerId, kind: 'PAYMENT' },
        select: { createdAt: true },
      }),
      tx.ledgerEntry.findMany({
        where: { farmerId, kind: { in: ['CHARGE', 'LATE_FEE'] }, dueDate: { not: null } },
        select: { dueDate: true },
        orderBy: { dueDate: 'asc' },
      }),
    ]);

    let score = 60;
    let onTimeCount = 0;
    let lateCount = 0;

    // Tool returns
    for (const r of rentals) {
      if ((r.lateDays ?? 0) > 0) {
        score -= 10;
        lateCount++;
      } else {
        score += 5;
        onTimeCount++;
      }
    }

    // Payments vs earliest due date
    const earliestDue = charges[0]?.dueDate ?? null;
    for (const p of payments) {
      if (earliestDue && p.createdAt > earliestDue) {
        score -= 10;
        lateCount++;
      } else {
        score += 5;
        onTimeCount++;
      }
    }

    const clamped = Math.max(0, Math.min(100, score));
    const reason = `${onTimeCount} on-time, ${lateCount} late (base 60, +5 on-time, -10 late)`;

    await tx.farmer.update({
      where: { id: farmerId },
      data: { reliabilityScore: clamped },
    });

    return { score: clamped, reason };
  },
};