// Owner: Gautham. A badge for the staff. It never changes the Rs 1,000 deposit.
import { prisma, type Db } from "../lib/prisma";
import { settle } from "./ledgerHistory";

const START = 60;
const ON_TIME = 5;
const LATE = -10;

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;

/** Counts the farmer's whole history again, so running it twice changes nothing. */
async function recompute(farmerId: string, tx: Db = prisma) {
  const [entries, returns] = await Promise.all([
    tx.ledgerEntry.findMany({ where: { farmerId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    tx.toolRental.findMany({ where: { farmerId, inAt: { not: null } }, select: { lateDays: true } }),
  ]);
  const { payments } = settle(entries);
  const latePaid = payments.filter((p) => p.late).length;
  const lateBack = returns.filter((r) => r.lateDays > 0).length;
  const paid = payments.length - latePaid;
  const back = returns.length - lateBack;

  const score = START + (paid + back) * ON_TIME + (latePaid + lateBack) * LATE;
  const reasons = [
    paid && `${count(paid, "payment")} on time`,
    latePaid && count(latePaid, "late payment"),
    back && `${count(back, "tool")} returned on time`,
    lateBack && `${count(lateBack, "tool")} returned late`,
  ].filter(Boolean);

  return tx.farmer.update({
    where: { id: farmerId },
    data: { reliabilityScore: Math.min(100, Math.max(0, score)), reliabilityReason: reasons.join(", ") || null },
    select: { reliabilityScore: true, reliabilityReason: true },
  });
}

export const reliabilityService = { recompute };
