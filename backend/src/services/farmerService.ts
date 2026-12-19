import type { Language, Prisma } from "@prisma/client";
import { HttpError, orConflict } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { bookingInclude, toBooking } from "./bookingView";
import { groupInclude, toGroup } from "./groupService";
import { ledgerService } from "./ledgerService";
import { rentalInclude, toRental } from "./tool.service";

export const farmerInclude = { village: { select: { name: true } } } satisfies Prisma.FarmerInclude;
type FarmerRow = Prisma.FarmerGetPayload<{ include: typeof farmerInclude }>;

/** Adds villageName and the balance, with one ledger query for the whole list. */
export async function toFarmers<T extends FarmerRow>(rows: T[]) {
  const balances = await ledgerService.balances(rows.map((f) => f.id));
  // The photo, address and Aadhaar digits belong to the farmer's own app: staff lists and public links never send them.
  return rows.map(({ village, photo: _photo, address: _address, aadhaarLast4: _aadhaar, ...farmer }) => ({
    ...farmer,
    villageName: village.name,
    balance: balances.get(farmer.id) ?? 0,
  }));
}

const toFarmer = async (row: FarmerRow) => (await toFarmers([row]))[0];

export async function listFarmers(q: { search?: string; villageId?: string; page: number; limit: number }) {
  const where: Prisma.FarmerWhereInput = {
    villageId: q.villageId,
    ...(q.search && {
      OR: [{ name: { contains: q.search, mode: "insensitive" } }, { phone: { contains: q.search } }],
    }),
  };
  const [rows, total] = await Promise.all([
    prisma.farmer.findMany({
      where,
      include: farmerInclude,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.farmer.count({ where }),
  ]);
  return { items: await toFarmers(rows), total };
}

/** null when the number is unknown. Also used to match missed calls. */
export async function farmerByPhone(phone: string) {
  const row = await prisma.farmer.findUnique({ where: { phone }, include: farmerInclude });
  return row && toFarmer(row);
}

export async function getFarmer(id: string) {
  const row = await prisma.farmer.findUnique({
    where: { id },
    include: {
      ...farmerInclude,
      fields: { orderBy: { createdAt: "asc" } },
      bookings: { include: bookingInclude, orderBy: { createdAt: "desc" } },
      group: { include: groupInclude },
      toolRentals: { where: { inAt: null }, include: rentalInclude, orderBy: { dueAt: "asc" } },
      messages: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!row) throw new HttpError(404, "Farmer not found");

  const { fields, bookings, group, toolRentals, messages, ...farmer } = row;
  return {
    ...(await toFarmer(farmer)),
    fields,
    bookings: bookings.map(toBooking),
    group: group && toGroup(group),
    toolRentals: toolRentals.map(toRental),
    messages: messages.map((m) => ({ ...m, farmerName: farmer.name })),
  };
}

export interface FarmerInput {
  name: string;
  phone: string;
  villageId: string;
  language?: Language;
  groupId?: string | null;
}

async function checkLinks({ villageId, groupId }: Partial<FarmerInput>) {
  if (villageId && !(await prisma.village.findUnique({ where: { id: villageId } }))) {
    throw new HttpError(404, "Village not found", { villageId: "not found" });
  }
  if (groupId && !(await prisma.farmerGroup.findUnique({ where: { id: groupId } }))) {
    throw new HttpError(404, "Group not found", { groupId: "not found" });
  }
}

const duplicatePhone = () =>
  new HttpError(409, "A farmer with this phone number already exists", { phone: "duplicate" });

// passbookToken and billToken are random UUIDs from the schema defaults.
export async function createFarmer(data: FarmerInput) {
  await checkLinks(data);
  return toFarmer(await orConflict(prisma.farmer.create({ data, include: farmerInclude }), duplicatePhone()));
}

export async function updateFarmer(id: string, data: Partial<FarmerInput>) {
  const farmer = await prisma.farmer.findUnique({ where: { id }, include: { ledGroups: true } });
  if (!farmer) throw new HttpError(404, "Farmer not found");
  await checkLinks(data);

  const led = data.groupId !== undefined && farmer.ledGroups.find((g) => g.id !== data.groupId);
  if (led) throw new HttpError(409, `${farmer.name} leads ${led.name}. Choose another leader first`, { groupId: "leader" });

  return toFarmer(
    await orConflict(prisma.farmer.update({ where: { id }, data, include: farmerInclude }), duplicatePhone()),
  );
}
