-- Vahan "Pay Your Tax" + PUC portal need the chassis last 5 on every lookup (CH plates).
ALTER TABLE "vehicles" ADD COLUMN "chassis5" VARCHAR(5);
