-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "regn_no" TEXT NOT NULL,
    "regn_date" DATE,
    "category" TEXT,
    "lookup_status" TEXT NOT NULL DEFAULT 'pending',
    "lookup_fails" INTEGER NOT NULL DEFAULT 0,
    "last_lookup_at" TIMESTAMPTZ(6),
    "next_lookup_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_documents" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "valid_upto" DATE,
    "source" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vehicle_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_vehicles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "alerts" JSONB NOT NULL DEFAULT '{}',
    "chassis_verified_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_reminders_sent" (
    "id" UUID NOT NULL,
    "user_vehicle_id" UUID NOT NULL,
    "doc_type" TEXT NOT NULL,
    "valid_upto" DATE NOT NULL,
    "day" INTEGER NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_reminders_sent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_regn_no_key" ON "vehicles"("regn_no");

-- CreateIndex
CREATE INDEX "vehicles_next_lookup_at_idx" ON "vehicles"("next_lookup_at");

-- CreateIndex
CREATE INDEX "vehicles_lookup_status_idx" ON "vehicles"("lookup_status");

-- CreateIndex
CREATE INDEX "vehicle_documents_valid_upto_idx" ON "vehicle_documents"("valid_upto");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_documents_vehicle_id_type_key" ON "vehicle_documents"("vehicle_id", "type");

-- CreateIndex
CREATE INDEX "user_vehicles_vehicle_id_idx" ON "user_vehicles"("vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_vehicles_user_id_vehicle_id_key" ON "user_vehicles"("user_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "vehicle_reminders_sent_sent_at_idx" ON "vehicle_reminders_sent"("sent_at");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_reminders_sent_user_vehicle_id_doc_type_valid_upto__key" ON "vehicle_reminders_sent"("user_vehicle_id", "doc_type", "valid_upto", "day");

-- AddForeignKey
ALTER TABLE "vehicle_documents" ADD CONSTRAINT "vehicle_documents_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_vehicles" ADD CONSTRAINT "user_vehicles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_vehicles" ADD CONSTRAINT "user_vehicles_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_reminders_sent" ADD CONSTRAINT "vehicle_reminders_sent_user_vehicle_id_fkey" FOREIGN KEY ("user_vehicle_id") REFERENCES "user_vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

