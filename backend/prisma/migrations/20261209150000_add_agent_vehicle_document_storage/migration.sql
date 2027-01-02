ALTER TABLE "agent_vehicles"
  ADD COLUMN "registrationDocumentPublicId" VARCHAR(2048),
  ADD COLUMN "insuranceDocumentPublicId" VARCHAR(2048),
  ADD COLUMN "roadworthinessDocumentPublicId" VARCHAR(2048);
