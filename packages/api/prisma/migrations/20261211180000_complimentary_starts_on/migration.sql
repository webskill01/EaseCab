-- Free members: optional plan start date (admin backdates a direct payer).
ALTER TABLE "complimentary_members" ADD COLUMN "starts_on" DATE;
