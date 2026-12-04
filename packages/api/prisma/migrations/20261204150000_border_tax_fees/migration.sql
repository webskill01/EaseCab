-- CreateTable
CREATE TABLE "border_tax_fees" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "order_id" TEXT NOT NULL,
    "payment_id" TEXT,
    "amount" INTEGER NOT NULL,
    "paid_at" TIMESTAMPTZ(6),
    "request_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "border_tax_fees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "border_tax_fees_order_id_key" ON "border_tax_fees"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "border_tax_fees_payment_id_key" ON "border_tax_fees"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "border_tax_fees_request_id_key" ON "border_tax_fees"("request_id");

-- CreateIndex
CREATE INDEX "border_tax_fees_user_id_created_at_idx" ON "border_tax_fees"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "border_tax_fees_paid_at_idx" ON "border_tax_fees"("paid_at");

-- AddForeignKey
ALTER TABLE "border_tax_fees" ADD CONSTRAINT "border_tax_fees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

