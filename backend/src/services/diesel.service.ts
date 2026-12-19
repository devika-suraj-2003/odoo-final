import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/errors';

export const dieselService = {
  async log(input: {
    machineId: string;
    jobId?: string;
    litres: number;
    amount: number;
    photoUrl?: string;
    at?: Date;
    engineHours?: number;
  }) {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new HttpError(400, 'amount must be a positive integer in rupees');
    }

    const machine = await prisma.machine.findUnique({ where: { id: input.machineId } });
    if (!machine) throw new HttpError(404, 'Machine not found');

    if (input.jobId && !(await prisma.job.findUnique({ where: { id: input.jobId } }))) {
      throw new HttpError(404, 'Job not found');
    }
    if (input.engineHours && machine.engineHours.lt(input.engineHours)) {
      await prisma.machine.update({ where: { id: machine.id }, data: { engineHours: input.engineHours } });
    }

    const entry = await prisma.dieselLog.create({
      data: {
        machineId: input.machineId,
        jobId: input.jobId ?? null,
        litres: input.litres,
        amount: input.amount,
        photoUrl: input.photoUrl ?? null,
        at: input.at ?? new Date(),
      },
    });

    return entry;
  },

  async list(machineId?: string) {
    const logs = await prisma.dieselLog.findMany({
      where: machineId ? { machineId } : undefined,
      include: {
        machine: { select: { id: true, name: true, type: true, expectedLitresPerHour: true } },
        job: { select: { id: true, startMeter: true, endMeter: true } },
      },
      orderBy: { at: 'desc' },
    });

    const items = logs.map((l) => {
      const litres = Number(l.litres);
      let anomaly = false;
      let expectedLitres: number | null = null;

      if (l.job && l.job.endMeter != null && l.machine.expectedLitresPerHour != null) {
        const hours = Number(l.job.endMeter) - Number(l.job.startMeter);
        if (hours > 0) {
          expectedLitres = Number((hours * Number(l.machine.expectedLitresPerHour)).toFixed(2));
          anomaly = litres > expectedLitres * 1.25;
        }
      }

      return {
        id: l.id,
        machineId: l.machineId,
        machineName: l.machine.name,
        jobId: l.jobId,
        litres,
        amount: l.amount,
        photoUrl: l.photoUrl,
        at: l.at,
        expectedLitres,
        anomaly,
      };
    });

    return { items, total: items.length };
  },
};