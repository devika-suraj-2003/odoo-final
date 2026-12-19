import { SubsidyStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/errors';

export const financeService = {
  // EMIs
  async listEmis(machineId?: string, unpaidOnly = false) {
    const items = await prisma.emi.findMany({
      where: {
        ...(machineId ? { machineId } : {}),
        ...(unpaidOnly ? { paidAt: null } : {}),
      },
      include: {
        machine: { select: { id: true, name: true, type: true } },
      },
      orderBy: { dueDate: 'asc' },
    });

    const totalUnpaid = items
      .filter((e) => !e.paidAt)
      .reduce((sum, e) => sum + e.amount, 0);

    return { items, total: items.length, totalUnpaid };
  },

  async createEmi(input: { machineId: string; dueDate: string; amount: number }) {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new HttpError(400, 'amount must be a positive integer in rupees');
    }

    const machine = await prisma.machine.findUnique({ where: { id: input.machineId } });
    if (!machine) throw new HttpError(404, 'Machine not found');

    return prisma.emi.create({
      data: {
        machineId: input.machineId,
        dueDate: new Date(input.dueDate),
        amount: input.amount,
      },
    });
  },

  async payEmi(emiId: string) {
    const emi = await prisma.emi.findUnique({ where: { id: emiId } });
    if (!emi) throw new HttpError(404, 'EMI not found');
    if (emi.paidAt) throw new HttpError(409, 'EMI already paid');

    return prisma.emi.update({
      where: { id: emiId },
      data: { paidAt: new Date() },
    });
  },

  /** Pays the oldest unpaid EMI of the machine. */
  async payOldestEmi(machineId: string) {
    const emis = await prisma.emi.findMany({ where: { machineId }, orderBy: { dueDate: 'asc' } });
    if (!emis.length) throw new HttpError(404, 'This machine has no EMIs');
    const next = emis.find((e) => !e.paidAt);
    if (!next) throw new HttpError(409, 'All EMIs are paid');
    return this.payEmi(next.id);
  },

  // 40% Subsidy Claims
  async listSubsidies(status?: SubsidyStatus) {
    const items = await prisma.subsidyClaim.findMany({
      where: status ? { status } : undefined,
      include: {
        machine: { select: { id: true, name: true, type: true, purchasePrice: true } },
      },
      orderBy: { appliedAt: 'desc' },
    });

    const totalClaimed = items.reduce((sum, s) => sum + s.amount, 0);
    const totalReceived = items
      .filter((s) => s.status === 'RECEIVED')
      .reduce((sum, s) => sum + s.amount, 0);

    return { items, total: items.length, totalClaimed, totalReceived };
  },

  async createSubsidy(input: { machineId: string; amount?: number; appliedAt?: string }) {
    const machine = await prisma.machine.findUnique({ where: { id: input.machineId } });
    if (!machine) throw new HttpError(404, 'Machine not found');

    // Default to 40% of purchasePrice if amount not explicitly provided
    const amount =
      input.amount ??
      (machine.purchasePrice ? Math.round(machine.purchasePrice * 0.4) : null);

    if (!amount || !Number.isInteger(amount) || amount <= 0) {
      throw new HttpError(
        400,
        'amount is required (or machine must have purchasePrice for 40% calculation)'
      );
    }

    return prisma.subsidyClaim.create({
      data: {
        machineId: machine.id,
        amount,
        status: 'APPLIED',
        appliedAt: input.appliedAt ? new Date(input.appliedAt) : new Date(),
      },
    });
  },

  async updateSubsidyStatus(subsidyId: string, status: SubsidyStatus) {
    const claim = await prisma.subsidyClaim.findUnique({ where: { id: subsidyId } });
    if (!claim) throw new HttpError(404, 'Subsidy claim not found');

    const now = new Date();
    return prisma.subsidyClaim.update({
      where: { id: subsidyId },
      data: {
        status,
        approvedAt: status === 'APPROVED' ? now : claim.approvedAt,
        receivedAt: status === 'RECEIVED' ? now : claim.receivedAt,
      },
    });
  },
};