import type { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { HttpError, orConflict } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { istDay } from "../lib/time";
import { signToken } from "../middleware/auth";

const publicUser = { id: true, name: true, role: true, phone: true } as const;
const staffUser = { ...publicUser, hourlyPay: true } as const;

// Compared when the phone is unknown, so both failures take equally long.
const NO_USER_HASH = bcrypt.hashSync("no such user", 10);

export async function login(phone: string, password: string) {
  const found = await prisma.user.findUnique({ where: { phone }, select: { ...publicUser, passwordHash: true } });
  const ok = await bcrypt.compare(password, found?.passwordHash ?? NO_USER_HASH);
  if (!found || !ok) throw new HttpError(401, "Invalid phone or password");

  const { passwordHash: _hash, ...user } = found;
  return { token: signToken(user), user };
}

export async function me(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: publicUser });
  if (!user) throw new HttpError(401, "This account no longer exists");
  return user;
}

export interface NewUser {
  name: string;
  phone: string;
  role: Role;
  password: string;
  hourlyPay?: number;
}

export async function createUser(createdBy: Role, { password, ...data }: NewUser) {
  // Staff accounts are fixed: only the owner can add a staff member, and never another owner
  if (createdBy !== "OWNER") throw new HttpError(403, "Only the owner can add staff");
  if (data.role === "OWNER") throw new HttpError(403, "There is only one owner account");
  const passwordHash = await bcrypt.hash(password, 10);
  return orConflict(
    prisma.user.create({ data: { ...data, passwordHash }, select: staffUser }),
    new HttpError(409, "A user with this phone number already exists", { phone: "duplicate" }),
  );
}

export const listUsers = (role?: Role) =>
  prisma.user.findMany({ where: { role }, select: staffUser, orderBy: { name: "asc" } });

export async function listOperators() {
  const today = istDay();
  const operators = await prisma.user.findMany({
    where: { role: "OPERATOR" },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      phone: true,
      leaves: { where: { from: { lt: today.end }, to: { gt: today.start } }, select: { id: true }, take: 1 },
    },
  });
  return operators.map(({ leaves, ...o }) => ({ ...o, onLeaveToday: leaves.length > 0 }));
}
