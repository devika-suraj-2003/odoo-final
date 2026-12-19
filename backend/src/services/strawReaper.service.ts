import { prisma } from '../lib/prisma';
import { AppError } from './ledger.service';

export const strawReaperService = {
  // List completed WHEAT HARVESTER jobs that don't yet have a suggested STRAW_REAPER booking
  async listSuggestions() {
    const jobs = await prisma.job.findMany({
      where: {
        endedAt: { not: null },
        booking: {
          machineType: 'HARVESTER',
          crop: 'WHEAT',
          status: 'DONE',
        },
        suggestedBookings: {
          none: { machineType: 'STRAW_REAPER' },
        },
      },
      include: {
        booking: {
          include: {
            farmer: { select: { id: true, name: true, phone: true } },
            field: { select: { id: true, name: true, acres: true } },
          },
        },
      },
      orderBy: { endedAt: 'desc' },
    });

    const items = jobs.map((j) => ({
      jobId: j.id,
      bookingId: j.bookingId,
      endedAt: j.endedAt,
      farmer: j.booking.farmer,
      field: {
        id: j.booking.field.id,
        name: j.booking.field.name,
        acres: Number(j.booking.field.acres),
      },
      acresDone: j.acresDone != null ? Number(j.acresDone) : Number(j.booking.field.acres),
    }));

    return { items, total: items.length };
  },

  // Create a STRAW_REAPER booking linked to the completed WHEAT HARVESTER job
  async createFromHarvesterJob(input: {
    jobId: string;
    createdBy: string;
    start?: string;
  }) {
    const job = await prisma.job.findUnique({
      where: { id: input.jobId },
      include: {
        booking: { include: { field: true } },
        suggestedBookings: { where: { machineType: 'STRAW_REAPER' } },
      },
    });

    if (!job) throw new AppError(404, 'Harvester job not found');
    if (job.booking.machineType !== 'HARVESTER' || job.booking.crop !== 'WHEAT') {
      throw new AppError(400, 'Straw reaper suggestion only applies to WHEAT HARVESTER jobs');
    }
    if (job.suggestedBookings.length > 0) {
      throw new AppError(409, 'Straw reaper booking already created for this harvester job');
    }

    const rateCard = await prisma.rateCard.findUnique({
      where: {
        machineType_season: {
          machineType: 'STRAW_REAPER',
          season: job.booking.season,
        },
      },
    });

    const lastBooking = await prisma.booking.findFirst({
      where: { machineType: 'STRAW_REAPER', season: job.booking.season },
      orderBy: { token: 'desc' },
      select: { token: true },
    });

    const nextToken = (lastBooking?.token ?? 0) + 1;
    const estQty = job.acresDone != null ? Number(job.acresDone) : Number(job.booking.field.acres);

    return prisma.booking.create({
      data: {
        token: nextToken,
        season: job.booking.season,
        farmerId: job.booking.farmerId,
        fieldId: job.booking.fieldId,
        groupId: job.booking.groupId,
        crop: 'WHEAT',
        machineType: 'STRAW_REAPER',
        start: input.start ? new Date(input.start) : null,
        unit: rateCard?.unit ?? 'ACRE',
        rate: rateCard?.rate ?? 1200,
        estQty,
        status: 'REQUESTED',
        suggestedFromJobId: job.id,
        createdBy: input.createdBy,
      },
    });
  },
};