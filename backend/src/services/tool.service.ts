import { ToolStatus, ToolType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { TOOL_DEPOSIT, TOOL_RATE } from '../lib/config';
import { HttpError } from '../lib/errors';
import { DAY } from '../lib/time';
import { rupees } from '../messages/format';
import { ledgerService } from './ledgerService';
import { messageService } from './messageService';
import { reliabilityService } from './reliability.service';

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
    if (existing) throw new HttpError(409, 'Tool code already exists');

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
  }) {
    if (!Number.isInteger(input.days) || input.days <= 0) {
      throw new HttpError(400, 'days must be a positive integer');
    }

    return prisma.$transaction(async (tx) => {
      const [tool, farmer] = await Promise.all([
        tx.tool.findUnique({ where: { id: input.toolId } }),
        tx.farmer.findUnique({ where: { id: input.farmerId } }),
      ]);

      if (!tool) throw new HttpError(404, 'Tool not found');
      if (!farmer) throw new HttpError(404, 'Farmer not found');
      if (tool.status !== 'IN_STORE') {
        throw new HttpError(409, `Tool is currently ${tool.status}`);
      }

      const overdue = await tx.toolRental.findFirst({
        where: { farmerId: farmer.id, inAt: null, dueAt: { lt: new Date() } },
      });
      if (overdue) throw new HttpError(409, `${farmer.name} has an overdue tool`);

      // Part of the update, so two checkouts at once cannot both take the tool.
      const { count } = await tx.tool.updateMany({
        where: { id: tool.id, status: 'IN_STORE' },
        data: { status: 'OUT' },
      });
      if (!count) throw new HttpError(409, 'Tool was just taken');

      const outAt = new Date();
      const dueAt = new Date(outAt.getTime() + input.days * 24 * 60 * 60 * 1000);
      const deposit = TOOL_DEPOSIT;
      const rent = TOOL_RATE * input.days;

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
      await ledgerService.charge(
        {
          farmerId: farmer.id,
          amount: rent,
          refType: 'ToolRental',
          refId: rental.id,
          note: `Tool rent (${tool.code}, ${input.days}d)`,
        },
        tx
      );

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
      throw new HttpError(400, 'damage must be a non-negative integer');
    }

    return prisma.$transaction(async (tx) => {
      const rental = await tx.toolRental.findUnique({
        where: { id: rentalId },
        include: { tool: true },
      });
      if (!rental) throw new HttpError(404, 'Tool rental not found');
      if (rental.inAt) throw new HttpError(409, 'Tool already checked in');

      const inAt = new Date();
      const msLate = inAt.getTime() - rental.dueAt.getTime();
      const lateDays = msLate > 0 ? Math.floor(msLate / DAY) : 0;
      const lateFee = lateDays * TOOL_RATE;

      const { count } = await tx.toolRental.updateMany({ where: { id: rental.id, inAt: null }, data: { inAt } });
      if (!count) throw new HttpError(409, 'Tool already checked in');

      // Only damage comes out of the deposit. Rent was charged at checkout and the late fee is owed.
      const damageFromDeposit = Math.min(rental.deposit, damage);
      const refund = rental.deposit - damageFromDeposit;
      const extraDamage = damage - damageFromDeposit;

      await tx.toolRental.update({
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

      const { farmerId, tool } = rental;
      const ref = { farmerId, refType: 'ToolRental', refId: rental.id } as const;
      if (lateFee > 0) {
        const note = `Late fee (${lateDays}d) for ${tool.code}`;
        await ledgerService.charge({ ...ref, kind: 'LATE_FEE', amount: lateFee, note }, tx);
      }
      if (damageFromDeposit > 0) {
        const note = `Damage kept from the deposit for ${tool.code}`;
        await tx.ledgerEntry.create({ data: { ...ref, kind: 'DAMAGE', amount: damageFromDeposit, note } });
      }
      if (extraDamage > 0) {
        await ledgerService.charge({ ...ref, amount: extraDamage, note: `Damage above the deposit for ${tool.code}` }, tx);
      }
      if (refund > 0) {
        await tx.ledgerEntry.create({
          data: { ...ref, kind: 'REFUND', amount: refund, note: `Deposit refund for ${tool.code}` },
        });
      }
      await messageService.create(farmerId, 'DEPOSIT_REFUND', { tool: tool.code, amount: rupees(refund) }, tx);

      await reliabilityService.recompute(farmerId, tx);

      return { days: rental.days, lateDays, rent: rental.rent, lateFee, damage, refund, extraDamage };
    });
  },
};