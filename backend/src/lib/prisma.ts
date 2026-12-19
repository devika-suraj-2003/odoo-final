import { PrismaClient, type Prisma } from "@prisma/client";

// Import this everywhere. Creating more clients opens more connection pools.
export const prisma = new PrismaClient();

/** Either the shared client or the `tx` inside prisma.$transaction. */
export type Db = Prisma.TransactionClient;
