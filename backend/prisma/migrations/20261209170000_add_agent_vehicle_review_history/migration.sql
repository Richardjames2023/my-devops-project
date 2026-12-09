CREATE TABLE "agent_vehicle_reviews" (
  "id" UUID NOT NULL,
  "agentVehicleId" UUID NOT NULL,
  "reviewerStaffAccountId" UUID,
  "decision" "AgentVehicleVerification" NOT NULL,
  "notes" VARCHAR(1000),
  "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_vehicle_reviews_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "agent_vehicle_reviews_agentVehicleId_reviewedAt_idx"
  ON "agent_vehicle_reviews"("agentVehicleId", "reviewedAt");
CREATE INDEX "agent_vehicle_reviews_reviewerStaffAccountId_idx"
  ON "agent_vehicle_reviews"("reviewerStaffAccountId");

ALTER TABLE "agent_vehicle_reviews"
  ADD CONSTRAINT "agent_vehicle_reviews_agentVehicleId_fkey"
  FOREIGN KEY ("agentVehicleId") REFERENCES "agent_vehicles"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_vehicle_reviews"
  ADD CONSTRAINT "agent_vehicle_reviews_reviewerStaffAccountId_fkey"
  FOREIGN KEY ("reviewerStaffAccountId") REFERENCES "staff_accounts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve the latest decision for vehicles rejected before review history existed.
INSERT INTO "agent_vehicle_reviews" (
  "id", "agentVehicleId", "reviewerStaffAccountId", "decision", "notes", "reviewedAt"
)
SELECT
  gen_random_uuid(), "id", "verifiedByStaffAccountId", "verificationStatus",
  "verificationNotes", "updatedAt"
FROM "agent_vehicles"
WHERE "verificationStatus" IN ('VERIFIED', 'REJECTED')
  AND "verifiedByStaffAccountId" IS NOT NULL;
