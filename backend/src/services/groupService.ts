import type { MachineType, Prisma } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { farmerInclude, toFarmers } from "./farmerService";

export const groupInclude = {
  leader: { select: { name: true } },
  members: { select: { id: true }, orderBy: { name: "asc" } },
  rates: true,
} satisfies Prisma.FarmerGroupInclude;
type GroupRow = Prisma.FarmerGroupGetPayload<{ include: typeof groupInclude }>;

export function toGroup({ leader, members, rates, ...group }: GroupRow) {
  return {
    ...group,
    leaderName: leader.name,
    memberIds: members.map((m) => m.id),
    rates: Object.fromEntries(rates.map((r) => [r.machineType, r.rate])) as Partial<Record<MachineType, number>>,
  };
}

export interface GroupInput {
  name: string;
  leaderFarmerId: string;
  memberIds?: string[];
  rates?: Partial<Record<MachineType, number>>;
}

export async function listGroups() {
  const [groups, farmers] = await Promise.all([
    prisma.farmerGroup.findMany({ include: groupInclude, orderBy: { name: "asc" } }),
    prisma.farmer.findMany({ where: { groupId: { not: null } }, include: farmerInclude, orderBy: { name: "asc" } }),
  ]);
  const members = await toFarmers(farmers);
  return groups.map((g) => ({ ...toGroup(g), members: members.filter((m) => m.groupId === g.id) }));
}

export async function groupMembers(id: string) {
  const group = await prisma.farmerGroup.findUnique({
    where: { id },
    include: {
      members: { include: { ...farmerInclude, fields: { orderBy: { createdAt: "asc" } } }, orderBy: { name: "asc" } },
    },
  });
  if (!group) throw new HttpError(404, "Group not found");
  const farmers = await toFarmers(group.members.map(({ fields: _fields, ...farmer }) => farmer));
  return group.members.map((m, i) => ({ farmer: farmers[i], fields: m.fields }));
}

async function addMembers(tx: Db, groupId: string, ids: string[]) {
  const farmers = await tx.farmer.findMany({ where: { id: { in: ids } }, include: { group: true } });
  if (farmers.length < ids.length) throw new HttpError(404, "Farmer not found", { memberIds: "not found" });
  const taken = farmers.find((f) => f.groupId && f.groupId !== groupId);
  if (taken) {
    throw new HttpError(409, `${taken.name} is already in ${taken.group?.name}`, { memberIds: "in another group" });
  }
  await tx.farmer.updateMany({ where: { id: { in: ids } }, data: { groupId } });
}

const setRates = (tx: Db, groupId: string, rates: GroupInput["rates"] = {}) =>
  tx.groupRate.createMany({
    data: Object.entries(rates).map(([type, rate]) => ({ groupId, machineType: type as MachineType, rate })),
  });

const load = async (tx: Db, id: string) =>
  toGroup(await tx.farmerGroup.findUniqueOrThrow({ where: { id }, include: groupInclude }));

/** The leader is always a member, listed or not. */
const withLeader = (leaderFarmerId: string, memberIds: string[] = []) => [...new Set([leaderFarmerId, ...memberIds])];

async function checkLeader(tx: Db, id: string) {
  if (!(await tx.farmer.findUnique({ where: { id } }))) {
    throw new HttpError(404, "Leader not found", { leaderFarmerId: "not found" });
  }
}

export const createGroup = ({ name, leaderFarmerId, memberIds, rates }: GroupInput) =>
  prisma.$transaction(async (tx) => {
    await checkLeader(tx, leaderFarmerId);
    const { id } = await tx.farmerGroup.create({ data: { name, leaderFarmerId } });
    await addMembers(tx, id, withLeader(leaderFarmerId, memberIds));
    await setRates(tx, id, rates);
    return load(tx, id);
  });

/** memberIds and rates replace the old ones when given. */
export const updateGroup = (id: string, { memberIds, rates, ...data }: Partial<GroupInput>) =>
  prisma.$transaction(async (tx) => {
    const group = await tx.farmerGroup.findUnique({ where: { id } });
    if (!group) throw new HttpError(404, "Group not found");
    if (data.leaderFarmerId) await checkLeader(tx, data.leaderFarmerId);

    const members = withLeader(data.leaderFarmerId ?? group.leaderFarmerId, memberIds);
    await addMembers(tx, id, members);
    if (memberIds) {
      await tx.farmer.updateMany({ where: { groupId: id, id: { notIn: members } }, data: { groupId: null } });
    }
    if (rates) {
      await tx.groupRate.deleteMany({ where: { groupId: id } });
      await setRates(tx, id, rates);
    }
    await tx.farmerGroup.update({ where: { id }, data });
    return load(tx, id);
  });

export const deleteGroup = (id: string) =>
  prisma.$transaction(async (tx) => {
    const group = await tx.farmerGroup.findUnique({ where: { id }, include: { _count: { select: { bookings: true } } } });
    if (!group) throw new HttpError(404, "Group not found");
    if (group._count.bookings) throw new HttpError(409, `${group.name} has bookings, so it cannot be deleted`);
    await tx.farmer.updateMany({ where: { groupId: id }, data: { groupId: null } });
    await tx.groupRate.deleteMany({ where: { groupId: id } });
    await tx.farmerGroup.delete({ where: { id } });
  });
