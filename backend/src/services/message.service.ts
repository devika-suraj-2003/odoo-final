import { prisma } from '../lib/prisma';

export const messageService = {
  async create(farmerId: string, event: string, data: Record<string, unknown> = {}) {
    const amount = data.amount ?? '';
    return prisma.message.create({
      data: {
        farmerId,
        event,
        textEn: `${event}: Rs ${amount} pending.`,
        textHi: `${event}: ₹${amount} बकाया है।`,
      },
    });
  },
};