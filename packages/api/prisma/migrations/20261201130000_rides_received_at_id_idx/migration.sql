-- Keyset paging for GET /internal/forwarder/rides: (received_at, id) range scan, no sort.
CREATE INDEX "rides_received_at_id_idx" ON "rides"("received_at", "id");
