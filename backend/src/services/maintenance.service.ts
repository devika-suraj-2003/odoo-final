import { BreakdownStatus, MachineType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/errors';

export const maintenanceService = {
  async getServiceBoard() {
    const machines = await prisma.machine.findMany({
      include: {
        serviceRecords: { orderBy: { date: 'desc' }, take: 1 },
        breakdowns: { where: { status: 'OPEN' } },
      },
      orderBy: { name: 'asc' },
    });

    const items = machines.map((m) => {
      const engineHours = Number(m.engineHours);
      const lastServiceAtHours = Number(m.lastServiceAtHours);
      const nextServiceAt = lastServiceAtHours + m.serviceIntervalHours;
      const hoursRemaining = Number((nextServiceAt - engineHours).toFixed(2));
      const serviceStatus =
        hoursRemaining <= 0 ? 'OVERDUE' : hoursRemaining <= 25 ? 'DUE_SOON' : 'OK';

      return {
        id: m.id,
        name: m.name,
        type: m.type,
        status: m.status,
        engineHours,
        lastServiceAtHours,
        serviceIntervalHours: m.serviceIntervalHours,
        nextServiceAt,
        hoursRemaining,
        serviceStatus,
        openBreakdowns: m.breakdowns.length,
        lastServiceDate: m.serviceRecords[0]?.date ?? null,
      };
    });

    return { items, total: items.length };
  },

  async logService(input: {
    machineId: string;
    atHours?: number;
    date?: string;
    notes?: string;
    parts?: { partId: string; qty: number }[];
  }) {
    return prisma.$transaction(async (tx) => {
      const machine = await tx.machine.findUnique({ where: { id: input.machineId } });
      if (!machine) throw new HttpError(404, 'Machine not found');

      const atHours = input.atHours ?? Number(machine.engineHours);
      const record = await tx.serviceRecord.create({
        data: {
          machineId: machine.id,
          atHours,
          date: input.date ? new Date(input.date) : new Date(),
          notes: input.notes ?? null,
        },
      });

      if (input.parts && input.parts.length > 0) {
        for (const p of input.parts) {
          const part = await tx.sparePart.findUnique({ where: { id: p.partId } });
          if (!part) throw new HttpError(404, `Spare part ${p.partId} not found`);
          if (part.stock < p.qty) {
            throw new HttpError(409, `Insufficient stock for ${part.name}`, {
              available: part.stock,
              requested: p.qty,
            });
          }

          await tx.sparePart.update({
            where: { id: part.id },
            data: { stock: { decrement: p.qty } },
          });

          await tx.partUsage.create({
            data: {
              serviceRecordId: record.id,
              partId: part.id,
              qty: p.qty,
            },
          });
        }
      }

      await tx.machine.update({
        where: { id: machine.id },
        data: {
          lastServiceAtHours: atHours,
          engineHours: Math.max(Number(machine.engineHours), atHours),
          status: machine.status === 'SERVICE' ? 'AVAILABLE' : machine.status,
        },
      });

      return record;
    });
  },

  async listParts(lowStockOnly = false) {
    const parts = await prisma.sparePart.findMany({ orderBy: { name: 'asc' } });
    const items = lowStockOnly ? parts.filter((p) => p.stock <= p.minStock) : parts;
    return {
      items: items.map((p) => ({ ...p, isLowStock: p.stock <= p.minStock })),
      total: items.length,
    };
  },

  async createPart(input: {
    name: string;
    machineType?: MachineType | null;
    stock: number;
    minStock: number;
  }) {
    return prisma.sparePart.create({
      data: {
        name: input.name,
        machineType: input.machineType ?? null,
        stock: input.stock,
        minStock: input.minStock,
      },
    });
  },

  async adjustPartStock(partId: string, delta: number) {
    const part = await prisma.sparePart.findUnique({ where: { id: partId } });
    if (!part) throw new HttpError(404, 'Spare part not found');
    const nextStock = part.stock + delta;
    if (nextStock < 0) {
      throw new HttpError(409, 'Stock cannot go below zero', { current: part.stock, delta });
    }
    return prisma.sparePart.update({
      where: { id: partId },
      data: { stock: nextStock },
    });
  },

  async listBreakdowns(status?: BreakdownStatus) {
    const items = await prisma.breakdown.findMany({
      where: status ? { status } : undefined,
      include: {
        machine: { select: { id: true, name: true, type: true, status: true } },
        reportedByUser: { select: { id: true, name: true, role: true } },
        part: { select: { id: true, name: true } },
      },
      orderBy: { at: 'desc' },
    });
    return { items, total: items.length };
  },

  async reportBreakdown(input: {
    machineId: string;
    reportedBy: string;
    description: string;
    partId?: string;
    photoUrl?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const machine = await tx.machine.findUnique({ where: { id: input.machineId } });
      if (!machine) throw new HttpError(404, 'Machine not found');

      const breakdown = await tx.breakdown.create({
        data: {
          machineId: input.machineId,
          reportedBy: input.reportedBy,
          description: input.description,
          partId: input.partId ?? null,
          photoUrl: input.photoUrl ?? null,
          status: 'OPEN',
        },
      });

      await tx.machine.update({
        where: { id: input.machineId },
        data: { status: 'BROKEN' },
      });

      return breakdown;
    });
  },

  /** The mechanic has begun: the machine shows as "in service". */
  async startRepair(breakdownId: string) {
    const breakdown = await prisma.breakdown.findUnique({ where: { id: breakdownId } });
    if (!breakdown) throw new HttpError(404, 'Breakdown not found');
    if (breakdown.status === 'FIXED') throw new HttpError(409, 'Breakdown already fixed');
    await prisma.machine.update({ where: { id: breakdown.machineId }, data: { status: 'SERVICE' } });
    return breakdown;
  },

  /** Uses 1 of the broken part, if the report names one. */
  async fixBreakdown(breakdownId: string) {
    return prisma.$transaction(async (tx) => {
      const breakdown = await tx.breakdown.findUnique({ where: { id: breakdownId } });
      if (!breakdown) throw new HttpError(404, 'Breakdown not found');
      if (breakdown.status === 'FIXED') throw new HttpError(409, 'Breakdown already fixed');

      if (breakdown.partId) {
        const { count } = await tx.sparePart.updateMany({
          where: { id: breakdown.partId, stock: { gt: 0 } },
          data: { stock: { decrement: 1 } },
        });
        if (!count) throw new HttpError(409, 'The part is not in stock', { partId: 'not in stock' });
        await tx.partUsage.create({ data: { breakdownId: breakdown.id, partId: breakdown.partId, qty: 1 } });
      }

      const updated = await tx.breakdown.update({
        where: { id: breakdown.id },
        data: { status: 'FIXED', fixedAt: new Date() },
      });

      const remainingOpen = await tx.breakdown.count({
        where: { machineId: breakdown.machineId, status: 'OPEN' },
      });

      if (remainingOpen === 0) {
        await tx.machine.update({
          where: { id: breakdown.machineId },
          data: { status: 'AVAILABLE' },
        });
      }

      return updated;
    });
  },
};