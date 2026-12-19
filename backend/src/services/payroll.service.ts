import { prisma } from '../lib/prisma';
import { AppError } from './ledger.service';

export const payrollService = {
  async list(operatorId?: string) {
    const items = await prisma.operatorPayment.findMany({
      where: operatorId ? { operatorId } : undefined,
      include: {
        operator: { select: { id: true, name: true, phone: true, hourlyPay: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      items: items.map((p) => ({
        ...p,
        hours: Number(p.hours),
      })),
      total: items.length,
    };
  },

  async generate(input: { operatorId: string; periodFrom: string; periodTo: string }) {
    const from = new Date(input.periodFrom);
    const to = new Date(input.periodTo);
    if (to <= from) {
      throw new AppError(400, 'periodTo must be after periodFrom');
    }

    const operator = await prisma.user.findUnique({ where: { id: input.operatorId } });
    if (!operator) throw new AppError(404, 'Operator not found');
    if (operator.role !== 'OPERATOR') {
      throw new AppError(400, 'User is not an operator');
    }

    const bookings = await prisma.booking.findMany({
      where: {
        operatorId: operator.id,
        status: 'DONE',
        job: {
          endedAt: { gte: from, lte: to },
        },
      },
      include: { job: true },
    });

    let totalHours = 0;
    for (const b of bookings) {
      if (b.job && b.job.endMeter != null) {
        const diff = Number(b.job.endMeter) - Number(b.job.startMeter);
        if (diff > 0) totalHours += diff;
      }
    }

    const hours = Number(totalHours.toFixed(2));
    const amount = Math.round(hours * operator.hourlyPay);

    const payment = await prisma.operatorPayment.create({
      data: {
        operatorId: operator.id,
        periodFrom: from,
        periodTo: to,
        hours,
        amount,
      },
      include: {
        operator: { select: { id: true, name: true, hourlyPay: true } },
      },
    });

    return { ...payment, hours: Number(payment.hours), jobCount: bookings.length };
  },

  async markPaid(paymentId: string) {
    const existing = await prisma.operatorPayment.findUnique({ where: { id: paymentId } });
    if (!existing) throw new AppError(404, 'Operator payment not found');
    if (existing.paidAt) throw new AppError(409, 'Payment already marked as paid');

    const updated = await prisma.operatorPayment.update({
      where: { id: paymentId },
      data: { paidAt: new Date() },
    });

    return { ...updated, hours: Number(updated.hours) };
  },
};