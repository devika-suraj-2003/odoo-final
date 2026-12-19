/*
  Warnings:

  - Changed the type of `crop` on the `Booking` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Changed the type of `crop` on the `Field` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- CreateEnum
CREATE TYPE "Crop" AS ENUM ('SOYBEAN', 'WHEAT', 'OTHER');

-- AlterTable
ALTER TABLE "Booking" DROP COLUMN "crop",
ADD COLUMN     "crop" "Crop" NOT NULL;

-- AlterTable
ALTER TABLE "Field" DROP COLUMN "crop",
ADD COLUMN     "crop" "Crop" NOT NULL;
