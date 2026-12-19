import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/errors';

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
      throw new HttpError(400, 'periodTo must be after periodFrom');
    }

    const operator = await prisma.user.findUnique({ where: { id: input.operatorId } });
    if (!operator) throw new HttpError(404, 'Operator not found');
    if (operator.role !== 'OPERATOR') {
      throw new HttpError(400, 'User is not an operator');
    }

    const bookings = await prisma.booking.findMany({
      where: {
        operatorId: operator.id,
        status: 'DONE',
        job: {
          endedAt: { gte: from, lt: to },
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

  /** Pays the hours of one period. The end is exclusive. */
  async payPeriod(operatorId: string, from: Date, to: Date) {
    const inPeriod = { operatorId, periodFrom: { lt: to }, periodTo: { gt: from } };
    if (await prisma.operatorPayment.findFirst({ where: { ...inPeriod, paidAt: { not: null } } })) {
      throw new HttpError(409, 'Already paid for this period');
    }
    const ready = await prisma.operatorPayment.findFirst({ where: { operatorId, periodFrom: from, periodTo: to } });
    const payment =
      ready ?? (await this.generate({ operatorId, periodFrom: from.toISOString(), periodTo: to.toISOString() }));
    if (Number(payment.hours) <= 0) {
      await prisma.operatorPayment.delete({ where: { id: payment.id } });
      throw new HttpError(409, 'No hours in this period');
    }
    await this.markPaid(payment.id);
  },

  async markPaid(paymentId: string) {
    const existing = await prisma.operatorPayment.findUnique({ where: { id: paymentId } });
    if (!existing) throw new HttpError(404, 'Operator payment not found');
    if (existing.paidAt) throw new HttpError(409, 'Payment already marked as paid');

    const updated = await prisma.operatorPayment.update({
      where: { id: paymentId },
      data: { paidAt: new Date() },
    });

    return { ...updated, hours: Number(updated.hours) };
  },
};