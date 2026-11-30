-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN     "challan_checked_at" TIMESTAMPTZ(6),
ADD COLUMN     "challan_next_at" TIMESTAMPTZ(6),
ADD COLUMN     "challan_status" TEXT NOT NULL DEFAULT 'never';

-- AlterTable
ALTER TABLE "user_vehicles" ADD COLUMN     "challan_on" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "papers_on" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "challans" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "challan_no" TEXT NOT NULL,
    "issued_on" DATE,
    "state" TEXT,
    "amount" INTEGER,
    "status" TEXT NOT NULL,
    "offence" TEXT,
    "section" TEXT,
    "location" TEXT,
    "photo_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fetched_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "challans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "challans_challan_no_key" ON "challans"("challan_no");

-- CreateIndex
CREATE INDEX "challans_vehicle_id_status_idx" ON "challans"("vehicle_id", "status");

-- CreateIndex
CREATE INDEX "vehicles_challan_next_at_idx" ON "vehicles"("challan_next_at");

-- AddForeignKey
ALTER TABLE "challans" ADD CONSTRAINT "challans_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

