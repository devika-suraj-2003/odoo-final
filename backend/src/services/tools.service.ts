import prisma from '../lib/prisma';
import { AppError } from './ledger.service';
import { reliabilityService } from './reliability.service';
import { messageService } from './message.service';

const DEPOSIT_RS = 1000;
const DAILY_RENT_RS = 300;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const toolsService = {
  async checkout(input: {
    toolId: number;
    farmerId: number;
    days: number;
    condition: string;
    photo: string;
  }) {
    const now = new Date();
    const dueAt = new Date(now.getTime() + input.days * MS_PER_DAY);
    const rent = input.days * DAILY_RENT_RS;

    return prisma.$transaction(async (tx) => {
      const [tool, farmer, overdueRental] = await Promise.all([
        tx.tool.findUnique({ where: { id: input.toolId } }),
        tx.farmer.findUnique({ where: { id: input.farmerId } }),
        tx.toolRental.findFirst({
          where: {
            farmerId: input.farmerId,
            inAt: null,
            dueAt: { lt: now },
          },
        }),
      ]);

      if (!tool) throw new AppError(404, 'Tool not found');
      if (!farmer) throw new AppError(404, 'Farmer not found');
      if (tool.status !== 'IN_STORE') {
        throw new AppError(409, `Tool is currently ${tool.status}`);
      }
      if (overdueRental) {
        throw new AppError(409, 'Farmer already has an overdue tool', {
          overdueRentalId: overdueRental.id,
          dueAt: overdueRental.dueAt,
        });
      }

      const rental = await tx.toolRental.create({
        data: {
          toolId: input.toolId,
          farmerId: input.farmerId,
          days: input.days,
          outAt: now,
          dueAt,
          outCondition: input.condition,
          outPhoto: input.photo,
          deposit: DEPOSIT_RS,
          rent,
          lateDays: 0,
          lateFee: 0,
          damage: 0,
          refund: 0,
        },
      });

      await tx.tool.update({
        where: { id: input.toolId },
        data: { status: 'OUT' },
      });

      await tx.ledgerEntry.createMany({
        data: [
          {
            farmerId: input.farmerId,
            kind: 'DEPOSIT',
            amount: DEPOSIT_RS,
            refType: 'TOOL_RENTAL',
            refId: rental.id,
            note: `Deposit for tool ${tool.code}`,
          },
          {
            farmerId: input.farmerId,
            kind: 'CHARGE',
            amount: rent,
            refType: 'TOOL_RENTAL',
            refId: rental.id,
            dueDate: dueAt,
            note: `Tool rent (${tool.code}) for ${input.days} days`,
          },
        ],
      });

      return rental;
    });
  },

  async checkin(
    rentalId: number,
    input: { condition: string; photo: string; damage: number }
  ) {
    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const rental = await tx.toolRental.findUnique({
        where: { id: rentalId },
        include: { tool: true },
      });

      if (!rental) throw new AppError(404, 'Tool rental not found');
      if (rental.inAt) throw new AppError(409, 'Tool already checked in');

      const lateDays =
        now > rental.dueAt
          ? Math.floor((now.getTime() - rental.dueAt.getTime()) / MS_PER_DAY)
          : 0;
      const lateFee = lateDays * DAILY_RENT_RS;

      const damageFromDeposit = Math.min(input.damage, DEPOSIT_RS);
      const excessDamage = Math.max(0, input.damage - DEPOSIT_RS);
      const refund = Math.max(0, DEPOSIT_RS - input.damage);

      const updatedRental = await tx.toolRental.update({
        where: { id: rentalId },
        data: {
          inAt: now,
          inCondition: input.condition,
          inPhoto: input.photo,
          lateDays,
          lateFee,
          damage: input.damage,
          refund,
        },
      });

      await tx.tool.update({
        where: { id: rental.toolId },
        data: { status: input.damage > 0 ? 'DAMAGED' : 'IN_STORE' },
      });

      const ledgerRows: Array<{
        farmerId: number;
        kind: 'DAMAGE' | 'REFUND' | 'LATE_FEE' | 'CHARGE';
        amount: number;
        refType: string;
        refId: number;
        note: string;
      }> = [];

      if (damageFromDeposit > 0) {
        ledgerRows.push({
          farmerId: rental.farmerId,
          kind: 'DAMAGE',
          amount: damageFromDeposit,
          refType: 'TOOL_RENTAL',
          refId: rental.id,
          note: `Damage deducted from deposit (${rental.tool.code})`,
        });
      }

      if (excessDamage > 0) {
        ledgerRows.push({
          farmerId: rental.farmerId,
          kind: 'CHARGE',
          amount: excessDamage,
          refType: 'TOOL_RENTAL',
          refId: rental.id,
          note: `Damage above Rs 1,000 deposit (${rental.tool.code})`,
        });
      }

      if (refund > 0) {
        ledgerRows.push({
          farmerId: rental.farmerId,
          kind: 'REFUND',
          amount: refund,
          refType: 'TOOL_RENTAL',
          refId: rental.id,
          note: `Deposit refund (${rental.tool.code})`,
        });
      }

      if (lateFee > 0) {
        ledgerRows.push({
          farmerId: rental.farmerId,
          kind: 'LATE_FEE',
          amount: lateFee,
          refType: 'TOOL_RENTAL',
          refId: rental.id,
          note: `Late fee: ${lateDays} days x Rs 300 (${rental.tool.code})`,
        });
      }

      if (ledgerRows.length > 0) {
        await tx.ledgerEntry.createMany({ data: ledgerRows });
      }

      const reliability = await reliabilityService.recompute(rental.farmerId, tx);

      return { rental: updatedRental, lateDays, lateFee, refund, excessDamage, reliability };
    });
  },

  async listTools() {
    const tools = await prisma.tool.findMany({
      include: {
        rentals: {
          where: { inAt: null },
          include: { farmer: { select: { id: true, name: true, phone: true } } },
          take: 1,
        },
      },
      orderBy: { code: 'asc' },
    });

    const items = tools.map((t) => {
      const active = t.rentals[0] ?? null;
      return {
        id: t.id,
        code: t.code,
        type: t.type,
        status: t.status,
        currentRentalId: active?.id ?? null,
        farmer: active?.farmer ?? null,
        dueAt: active?.dueAt ?? null,
      };
    });

    return { items, total: items.length };
  },

  async listOverdue() {
    const now = new Date();
    const overdue = await prisma.toolRental.findMany({
      where: { inAt: null, dueAt: { lt: now } },
      include: {
        tool: true,
        farmer: { include: { village: true } },
      },
      orderBy: { dueAt: 'asc' },
    });

    const items = await Promise.all(
      overdue.map(async (r) => {
        const daysLate = Math.max(1, Math.floor((now.getTime() - r.dueAt.getTime()) / MS_PER_DAY));
        await messageService.create(r.farmerId, 'TOOL_OVERDUE', {
          toolCode: r.tool.code,
          daysLate,
          lateFee: daysLate * DAILY_RENT_RS,
        });

        return {
          rentalId: r.id,
          toolId: r.toolId,
          toolCode: r.tool.code,
          toolType: r.tool.type,
          farmerId: r.farmerId,
          farmerName: r.farmer.name,
          phone: r.farmer.phone,
          village: r.farmer.village?.name ?? null,
          dueAt: r.dueAt,
          daysLate,
          accruedLateFee: daysLate * DAILY_RENT_RS,
        };
      })
    );

    return { items, total: items.length };
  },
};