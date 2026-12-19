import { prisma, type Db } from "../src/lib/prisma";

/** Runs against the real database with a throwaway farmer, then rolls everything back. */
export async function withFarmer(run: (tx: Db, farmerId: string) => Promise<void>) {
  const rollback = new Error("rollback");
  await prisma
    .$transaction(async (tx) => {
      const id = `test-${crypto.randomUUID()}`;
      const district = await tx.district.create({ data: { name: id, bighaToAcre: "0.25" } });
      const village = await tx.village.create({ data: { name: "Sanwer", districtId: district.id, lat: 22.97, lng: 75.83 } });
      const farmer = await tx.farmer.create({ data: { name: "Shivram Patel", phone: id, villageId: village.id } });
      await run(tx, farmer.id);
      throw rollback;
    })
    .catch((err) => {
      if (err !== rollback) throw err;
    });
}
