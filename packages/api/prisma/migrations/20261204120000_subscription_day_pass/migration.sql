-- Phase 35: Rs 49 day pass. App access only; expires_at keeps meaning "member".
ALTER TABLE "subscriptions" ADD COLUMN "day_pass_until" TIMESTAMPTZ(6);
