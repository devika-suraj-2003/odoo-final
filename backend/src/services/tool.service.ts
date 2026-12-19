import { ToolStatus, ToolType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from './ledger.service';
import { reliabilityService } from './reliability.service';

const DAILY_RENT: Record<ToolType, number> = {
  SPRAYER: 250,
  PUMP: 400,
};

const LATE_FEE_PER_DAY = 100;
const DEFAULT_DEPOSIT = 1000;

export const toolService = {
  async list(status?: ToolStatus) {
    const tools = await prisma.tool.findMany({
      where: status ? { status } : undefined,
      include: {
        rentals: {
          where: { inAt: null },
          include: { farmer: { select: { id: true, name: true, phone: true } } },
          take: 1,
        },
      },
      orderBy: { code: 'asc' },
    });

    return { items: tools, total: tools.length };
  },

  async create(input: { code: string; type: ToolType }) {
    const existing = await prisma.tool.findUnique({ where: { code: input.code } });
    if (existing) throw new AppError(409, 'Tool code already exists');

    return prisma.tool.create({
      data: {
        code: input.code,
        type: input.type,
        status: 'IN_STORE',
      },
    });
  },

  async checkout(input: {
    toolId: string;
    farmerId: string;
    days: number;
    outCondition: string;
    outPhoto: string;
    deposit?: number;
  }) {
    if (!Number.isInteger(input.days) || input.days <= 0) {
      throw new AppError(400, 'days must be a positive integer');
    }

    return prisma.$transaction(async (tx) => {
      const [tool, farmer] = await Promise.all([
        tx.tool.findUnique({ where: { id: input.toolId } }),
        tx.farmer.findUnique({ where: { id: input.farmerId } }),
      ]);

      if (!tool) throw new AppError(404, 'Tool not found');
      if (!farmer) throw new AppError(404, 'Farmer not found');
      if (tool.status !== 'IN_STORE') {
        throw new AppError(409, `Tool is currently ${tool.status}`);
      }

      const outAt = new Date();
      const dueAt = new Date(outAt.getTime() + input.days * 24 * 60 * 60 * 1000);
      const deposit = input.deposit ?? DEFAULT_DEPOSIT;
      const rent = DAILY_RENT[tool.type] * input.days;

      const rental = await tx.toolRental.create({
        data: {
          toolId: tool.id,
          farmerId: farmer.id,
          days: input.days,
          outAt,
          dueAt,
          outCondition: input.outCondition,
          outPhoto: input.outPhoto,
          deposit,
          rent,
        },
      });

      await tx.tool.update({
        where: { id: tool.id },
        data: { status: 'OUT' },
      });

      await tx.ledgerEntry.create({
        data: {
          farmerId: farmer.id,
          kind: 'DEPOSIT',
          amount: deposit,
          refType: 'ToolRental',
          refId: rental.id,
          note: `Deposit for ${tool.code}`,
        },
      });

      return rental;
    });
  },

  async checkin(
    rentalId: string,
    input: {
      inCondition: string;
      inPhoto?: string;
      damage?: number;
      markDamaged?: boolean;
    }
  ) {
    const damage = input.damage ?? 0;
    if (!Number.isInteger(damage) || damage < 0) {
      throw new AppError(400, 'damage must be a non-negative integer');
    }

    return prisma.$transaction(async (tx) => {
      const rental = await tx.toolRental.findUnique({
        where: { id: rentalId },
        include: { tool: true },
      });
      if (!rental) throw new AppError(404, 'Tool rental not found');
      if (rental.inAt) throw new AppError(409, 'Tool already checked in');

      const inAt = new Date();
      const msLate = inAt.getTime() - rental.dueAt.getTime();
      const lateDays = msLate > 0 ? Math.ceil(msLate / (24 * 60 * 60 * 1000)) : 0;
      const lateFee = lateDays * LATE_FEE_PER_DAY;

      const totalDeductions = rental.rent + lateFee + damage;
      const refund = Math.max(0, rental.deposit - totalDeductions);
      const extraOwed = Math.max(0, totalDeductions - rental.deposit);

      const updated = await tx.toolRental.update({
        where: { id: rental.id },
        data: {
          inAt,
          inCondition: input.inCondition,
          inPhoto: input.inPhoto ?? null,
          lateDays,
          lateFee,
          damage,
          refund,
        },
      });

      await tx.tool.update({
        where: { id: rental.toolId },
        data: { status: input.markDamaged || damage > 0 ? 'DAMAGED' : 'IN_STORE' },
      });

      // Record rent charge
      await tx.ledgerEntry.create({
        data: {
          farmerId: rental.farmerId,
          kind: 'CHARGE',
          amount: rental.rent,
          refType: 'ToolRental',
          refId: rental.id,
          note: `Tool rent (${rental.tool.code}, ${rental.days}d)`,
        },
      });

      if (lateFee > 0) {
        await tx.ledgerEntry.create({
          data: {
            farmerId: rental.farmerId,
            kind: 'LATE_FEE',
            amount: lateFee,
            refType: 'ToolRental',
            refId: rental.id,
            note: `Late fee (${lateDays}d) for ${rental.tool.code}`,
          },
        });
      }

      if (damage > 0) {
        await tx.ledgerEntry.create({
          data: {
            farmerId: rental.farmerId,
            kind: 'DAMAGE',
            amount: damage,
            refType: 'ToolRental',
            refId: rental.id,
            note: `Damage charge for ${rental.tool.code}`,
          },
        });
      }

      // Apply deposit toward charges as PAYMENT, and record REFUND if any left over
      const depositUsed = Math.min(rental.deposit, totalDeductions);
      if (depositUsed > 0) {
        await tx.ledgerEntry.create({
          data: {
            farmerId: rental.farmerId,
            kind: 'PAYMENT',
            amount: depositUsed,
            method: 'CASH',
            refType: 'ToolRental',
            refId: rental.id,
            note: `Deposit applied for ${rental.tool.code}`,
          },
        });
      }

      if (refund > 0) {
        await tx.ledgerEntry.create({
          data: {
            farmerId: rental.farmerId,
            kind: 'REFUND',
            amount: refund,
            refType: 'ToolRental',
            refId: rental.id,
            note: `Deposit refund for ${rental.tool.code}`,
          },
        });
      }

      const reliability = await reliabilityService.recompute(rental.farmerId, tx);

      return {
        rental: updated,
        lateDays,
        lateFee,
        damage,
        refund,
        extraOwed,
        reliability,
      };
    });
  },
};