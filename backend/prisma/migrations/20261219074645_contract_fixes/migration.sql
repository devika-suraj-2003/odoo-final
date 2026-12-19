-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED');

-- DropForeignKey
ALTER TABLE "Message" DROP CONSTRAINT "Message_farmerId_fkey";

-- AlterTable
ALTER TABLE "Emi" ADD COLUMN     "lender" TEXT,
ADD COLUMN     "principal" INTEGER;

-- AlterTable
ALTER TABLE "Farmer" ALTER COLUMN "reliabilityScore" SET DEFAULT 60;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "phone" TEXT,
ADD COLUMN     "status" "MessageStatus" NOT NULL DEFAULT 'SENT',
ALTER COLUMN "farmerId" DROP NOT NULL;

-- Existing messages went to the farmer's own number
UPDATE "Message" SET "phone" = "Farmer"."phone" FROM "Farmer" WHERE "Farmer"."id" = "Message"."farmerId";
ALTER TABLE "Message" ALTER COLUMN "phone" SET NOT NULL;

-- AlterTable
ALTER TABLE "SubsidyClaim" ADD COLUMN     "scheme" TEXT;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
