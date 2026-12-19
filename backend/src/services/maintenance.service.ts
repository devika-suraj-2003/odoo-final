    import { MachineType } from '@prisma/client';
import prisma from '../lib/prisma';
import { AppError } from './ledger.service';

export const maintenanceService = {
  async getServiceDue() {
    const machines = await prisma.machine.findMany({
      orderBy: { name: 'asc' },
    });

    const items = machines.map((m) => {
      const hoursSinceService = Math.max(0, m.engineHours - m.lastServiceAtHours);
      const pctUsed =
        m.serviceIntervalHours > 0
          ? Math.round((hoursSinceService / m.serviceIntervalHours) * 100)
          : 0;

      const alertLevel = pctUsed >= 100 ? 'RED' : pctUsed >= 80 ? 'AMBER' : 'OK';
      const isDue = hoursSinceService >= m.serviceIntervalHours;

      return {
        machineId: m.id,
        name: m.name,
        type: m.type,
        regNo: m.regNo,
        status: m.status,
        engineHours: m.engineHours,
        lastServiceAtHours: m.lastServiceAtHours,
        serviceIntervalHours: m.serviceIntervalHours,
        hoursSinceService,
        pctUsed,
        alertLevel,
        isDue,
      };
    });

    items.sort((a, b) => b.pctUsed - a.pctUsed);
    return { items, total: items.length };
  },

  async recordService(
    machineId: number,
    input: {
      atHours: number;
      notes?: string;
      parts: Array<{ partId: number; qty: number }>;
    }
  ) {
    return prisma.$transaction(async (tx) => {
      const machine = await tx.machine.findUnique({ where: { id: machineId } });
      if (!machine) throw new AppError(404, 'Machine not found');

      if (input.atHours < machine.lastServiceAtHours) {
        throw new AppError(400, 'atHours cannot be less than lastServiceAtHours');
      }

      const record = await tx.serviceRecord.create({
        data: {
          machineId,
          atHours: input.atHours,
          date: new Date(),
          notes: input.notes ?? '',
        },
      });

      for (const p of input.parts) {
        const part = await tx.sparePart.findUnique({ where: { id: p.partId } });
        if (!part) throw new AppError(404, `Spare part ${p.partId} not found`);
        if (part.stock < p.qty) {
          throw new AppError(409, `Insufficient stock for ${part.name}`, {
            available: part.stock,
            requested: p.qty,
          });
        }

        await tx.sparePart.update({
          where: { id: p.partId },
          data: { stock: { decrement: p.qty } },
        });

        await tx.partUsage.create({
          data: {
            serviceRecordId: record.id,
            partId: p.partId,
            qty: p.qty,
          },
        });
      }

      const updatedMachine = await tx.machine.update({
        where: { id: machineId },
        data: {
          lastServiceAtHours: input.atHours,
          engineHours: Math.max(machine.engineHours, input.atHours),
          status: machine.status === 'SERVICE' ? 'AVAILABLE' : machine.status,
        },
      });

      return { record, machine: updatedMachine };
    });
  },

  // Spare Parts CRUD
  async listParts(machineType?: MachineType) {
    const parts = await prisma.sparePart.findMany({
      where: machineType ? { machineType } : undefined,
      orderBy: { name: 'asc' },
    });

    const items = parts.map((p) => ({
      ...p,
      lowStock: p.stock <= p.minStock,
      reorderQty: Math.max(0, p.minStock - p.stock),
    }));

    return { items, total: items.length };
  },

  async createPart(input: {
    name: string;
    machineType: MachineType;
    stock: number;
    minStock: number;
  }) {
    return prisma.sparePart.create({ data: input });
  },

  async updatePart(
    id: number,
    input: { name?: string; machineType?: MachineType; stock?: number; minStock?: number }
  ) {
    const existing = await prisma.sparePart.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Spare part not found');
    return prisma.sparePart.update({ where: { id }, data: input });
  },

  async deletePart(id: number) {
    const existing = await prisma.sparePart.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Spare part not found');
    await prisma.sparePart.delete({ where: { id } });
    return { deleted: true };
  },

  async getPreseasonParts(machineType?: MachineType) {
    const parts = await prisma.sparePart.findMany({
      where: machineType ? { machineType } : undefined,
      orderBy: [{ machineType: 'asc' }, { name: 'asc' }],
    });

    const items = parts.map((p) => ({
      id: p.id,
      name: p.name,
      machineType: p.machineType,
      stock: p.stock,
      minStock: p.minStock,
      lowStock: p.stock <= p.minStock,
      neededToStock: Math.max(0, p.minStock - p.stock),
    }));

    return { items, total: items.length };
  },

  // Mechanic Breakdown Alerts
  async getMechanicAlerts() {
    const breakdowns = await prisma.breakdown.findMany({
      where: { status: 'OPEN' },
      include: {
        machine: true,
        part: true,
      },
      orderBy: { at: 'desc' },
    });

    return { items: breakdowns, total: breakdowns.length };
  },

  async fixBreakdown(
    breakdownId: number,
    input: { parts?: Array<{ partId: number; qty: number }> }
  ) {
    return prisma.$transaction(async (tx) => {
      const breakdown = await tx.breakdown.findUnique({
        where: { id: breakdownId },
      });
      if (!breakdown) throw new AppError(404, 'Breakdown not found');
      if (breakdown.status === 'FIXED') {
        throw new AppError(409, 'Breakdown is already fixed');
      }

      if (input.parts && input.parts.length > 0) {
        for (const p of input.parts) {
          const part = await tx.sparePart.findUnique({ where: { id: p.partId } });
          if (!part) throw new AppError(404, `Spare part ${p.partId} not found`);
          if (part.stock < p.qty) {
            throw new AppError(409, `Insufficient stock for ${part.name}`);
          }

          await tx.sparePart.update({
            where: { id: p.partId },
            data: { stock: { decrement: p.qty } },
          });

          await tx.partUsage.create({
            data: {
              breakdownId,
              partId: p.partId,
              qty: p.qty,
            },
          });
        }
      }

      const fixed = await tx.breakdown.update({
        where: { id: breakdownId },
        data: { status: 'FIXED', fixedAt: new Date() },
      });

      await tx.machine.update({
        where: { id: breakdown.machineId },
        data: { status: 'AVAILABLE' },
      });

      return fixed;
    });
  },
};