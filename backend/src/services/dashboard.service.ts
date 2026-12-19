import prisma from '../lib/prisma';
import { messageService } from './message.service';

const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

export const strawReaperService = {
  // Called by Athul's job confirmation flow when a HARVESTER job is confirmed
  async onHarvestDone(job: { id: number; bookingId: number; acresDone?: number | null }) {
    const booking = await prisma.booking.findUnique({
      where: { id: job.bookingId },
      include: { farmer: true, field: true },
    });

    if (!booking || booking.machineType !== 'HARVESTER') {
      return null;
    }

    const rateCard = await prisma.rateCard.findFirst({
      where: { machineType: 'STRAW_REAPER' },
      orderBy: { id: 'desc' },
    });

    const suggestedStart = new Date(Date.now() + TWO_DAYS_MS);
    const estQty = job.acresDone ?? booking.estQty;

    const suggestion = await prisma.booking.create({
      data: {
        token: `SR-${Date.now().toString().slice(-6)}`,
        farmerId: booking.farmerId,
        fieldId: booking.fieldId,
        groupId: booking.groupId,
        crop: booking.crop,
        machineType: 'STRAW_REAPER',
        start: suggestedStart,
        travelMinutesBefore: 0,
        unit: rateCard?.unit ?? 'ACRE',
        rate: rateCard?.rate ?? 900,
        estQty,
        status: 'REQUESTED',
        createdBy: booking.createdBy,
      },
    });

    await messageService.create(booking.farmerId, 'STUBBLE_WARNING', {
      fieldName: booking.field.name,
      suggestedDate: suggestedStart.toISOString(),
      bookingToken: suggestion.token,
    });

    return suggestion;
  },

  async getSuggestions() {
    const items = await prisma.booking.findMany({
      where: {
        machineType: 'STRAW_REAPER',
        status: 'REQUESTED',
      },
      include: {
        farmer: { include: { village: true } },
        field: true,
      },
      orderBy: { start: 'asc' },
    });

    return { items, total: items.length };
  },
};