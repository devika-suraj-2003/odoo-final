// The requests inbox. Turning one into a booking is createBooking with a requestId.
import type { MachineType, Prisma, RequestSource, RequestStatus } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { seasonStart } from "../lib/time";
import { lockTokens } from "./bookingService";
import { messageService } from "./messageService";

const include = { farmer: { select: { name: true } } } satisfies Prisma.RequestInclude;

function toRequest<T extends { farmer: { name: string } | null }>({ farmer, ...request }: T) {
  return { ...request, farmerName: farmer?.name ?? null };
}

export interface RequestInput {
  source: RequestSource;
  phone: string;
  note?: string | null;
  machineType?: MachineType | null;
  audioUrl?: string | null;
}

/** Counts up through the season. Not a booking token: the farmer gets that one when the booking is made. */
async function provisionalToken(tx: Db) {
  await lockTokens(tx, "request");
  const { _max } = await tx.request.aggregate({ where: { createdAt: { gte: seasonStart() } }, _max: { token: true } });
  return (_max.token ?? 0) + 1;
}

/** A missed call gets a token and an automatic reply, even from an unknown number. */
export const createRequest = (input: RequestInput) =>
  prisma.$transaction(async (tx) => {
    const farmer = await tx.farmer.findUnique({ where: { phone: input.phone }, select: { id: true, name: true } });
    const token = input.source === "MISSED_CALL" ? await provisionalToken(tx) : null;
    const request = await tx.request.create({ data: { ...input, farmerId: farmer?.id, token }, include });

    const message = token ? await messageService.create({ phone: input.phone }, "MISSED_CALL_ACK", { token }, tx) : null;
    return { ...toRequest(request), message: message && { ...message, farmerName: farmer?.name ?? null } };
  });

export interface RequestFilter {
  status?: RequestStatus;
  source?: RequestSource;
  search?: string;
  page: number;
  limit: number;
}

export async function listRequests({ status, source, search, page, limit }: RequestFilter) {
  const where: Prisma.RequestWhereInput = {
    status,
    source,
    ...(search && {
      OR: [{ phone: { contains: search } }, { farmer: { name: { contains: search, mode: "insensitive" } } }],
    }),
  };
  const [rows, total] = await Promise.all([
    prisma.request.findMany({
      where,
      include,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.request.count({ where }),
  ]);
  return { items: rows.map(toRequest), total };
}

export interface RequestChange {
  status: "CALLED_BACK" | "CLOSED";
  closedReason?: string | null;
  /** Closed because no machine was free. */
  lostDemand?: boolean;
  machineType?: MachineType | null;
}

export async function updateRequest(id: string, { status, closedReason, lostDemand, machineType }: RequestChange) {
  if (!(await prisma.request.findUnique({ where: { id } }))) throw new HttpError(404, "Request not found");
  const closed = status === "CLOSED";
  const { count } = await prisma.request.updateMany({
    where: { id, status: { not: "BOOKED" } },
    data: {
      status,
      closedReason: closed ? closedReason : null,
      lostDemand: closed && lostDemand === true,
      machineType: machineType ?? undefined,
      calledBackAt: closed ? undefined : new Date(),
    },
  });
  if (!count) throw new HttpError(409, "This request is already booked", { status: "BOOKED" });
  return toRequest(await prisma.request.findUniqueOrThrow({ where: { id }, include }));
}
