ALTER TABLE "agent_vehicles"
  ADD COLUMN "registrationDocumentUrl" VARCHAR(2048),
  ADD COLUMN "insuranceDocumentUrl" VARCHAR(2048),
  ADD COLUMN "roadworthinessDocumentUrl" VARCHAR(2048),
  ADD COLUMN "verificationNotes" VARCHAR(1000),
  ADD COLUMN "verifiedByStaffAccountId" UUID;

CREATE INDEX "agent_vehicles_verifiedByStaffAccountId_idx"
  ON "agent_vehicles"("verifiedByStaffAccountId");

ALTER TABLE "agent_vehicles"
  ADD CONSTRAINT "agent_vehicles_verifiedByStaffAccountId_fkey"
  FOREIGN KEY ("verifiedByStaffAccountId") REFERENCES "staff_accounts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
