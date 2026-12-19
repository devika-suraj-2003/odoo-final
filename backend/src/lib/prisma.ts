import { PrismaClient } from "@prisma/client";

// Import this everywhere. Creating more clients opens more connection pools.
export const prisma = new PrismaClient();
