-- Farmer app login
CREATE TABLE "FarmerLogin" (
    "farmerId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FarmerLogin_pkey" PRIMARY KEY ("farmerId")
);

-- AddForeignKey
ALTER TABLE "FarmerLogin" ADD CONSTRAINT "FarmerLogin_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
