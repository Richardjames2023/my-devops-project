CREATE TYPE "DeliveryAgentAvailability" AS ENUM ('OFFLINE', 'AVAILABLE', 'ON_DELIVERY', 'UNAVAILABLE');
CREATE TYPE "AgentVehicleType" AS ENUM ('MOTORCYCLE', 'CAR', 'VAN', 'BICYCLE', 'TRUCK', 'OTHER');
CREATE TYPE "AgentVehicleOwnership" AS ENUM ('PERSONAL', 'COMPANY', 'LEASED', 'OTHER');
CREATE TYPE "AgentVehicleVerification" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED');
CREATE TYPE "AgentShiftStatus" AS ENUM ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED');

CREATE TABLE "delivery_hubs" (
  "id" UUID NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "address" TEXT,
  "city" VARCHAR(100),
  "state" VARCHAR(100),
  "country" VARCHAR(100) NOT NULL DEFAULT 'Nigeria',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "delivery_hubs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "delivery_hubs_code_key" ON "delivery_hubs"("code");
CREATE INDEX "delivery_hubs_isActive_name_idx" ON "delivery_hubs"("isActive", "name");

CREATE TABLE "delivery_agent_profiles" (
  "id" UUID NOT NULL,
  "staffAccountId" UUID NOT NULL,
  "agentCode" VARCHAR(40) NOT NULL,
  "phone" VARCHAR(30),
  "photoUrl" TEXT,
  "emergencyContactName" VARCHAR(160),
  "emergencyContactPhone" VARCHAR(30),
  "emergencyContactRelationship" VARCHAR(80),
  "availabilityStatus" "DeliveryAgentAvailability" NOT NULL DEFAULT 'OFFLINE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "delivery_agent_profiles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "delivery_agent_profiles_staffAccountId_key" ON "delivery_agent_profiles"("staffAccountId");
CREATE UNIQUE INDEX "delivery_agent_profiles_agentCode_key" ON "delivery_agent_profiles"("agentCode");
CREATE INDEX "delivery_agent_profiles_availabilityStatus_idx" ON "delivery_agent_profiles"("availabilityStatus");
ALTER TABLE "delivery_agent_profiles" ADD CONSTRAINT "delivery_agent_profiles_staffAccountId_fkey"
  FOREIGN KEY ("staffAccountId") REFERENCES "staff_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "delivery_agent_hub_assignments" (
  "id" UUID NOT NULL,
  "deliveryAgentProfileId" UUID NOT NULL,
  "deliveryHubId" UUID NOT NULL,
  "assignedByStaffAccountId" UUID,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "unassignedAt" TIMESTAMP(3),
  CONSTRAINT "delivery_agent_hub_assignments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "delivery_agent_hub_assignments_deliveryAgentProfileId_unassignedAt_idx"
  ON "delivery_agent_hub_assignments"("deliveryAgentProfileId", "unassignedAt");
CREATE INDEX "delivery_agent_hub_assignments_deliveryHubId_unassignedAt_idx"
  ON "delivery_agent_hub_assignments"("deliveryHubId", "unassignedAt");
CREATE INDEX "delivery_agent_hub_assignments_assignedByStaffAccountId_idx"
  ON "delivery_agent_hub_assignments"("assignedByStaffAccountId");
ALTER TABLE "delivery_agent_hub_assignments" ADD CONSTRAINT "delivery_agent_hub_assignments_deliveryAgentProfileId_fkey"
  FOREIGN KEY ("deliveryAgentProfileId") REFERENCES "delivery_agent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_agent_hub_assignments" ADD CONSTRAINT "delivery_agent_hub_assignments_deliveryHubId_fkey"
  FOREIGN KEY ("deliveryHubId") REFERENCES "delivery_hubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "delivery_agent_hub_assignments" ADD CONSTRAINT "delivery_agent_hub_assignments_assignedByStaffAccountId_fkey"
  FOREIGN KEY ("assignedByStaffAccountId") REFERENCES "staff_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "agent_vehicles" (
  "id" UUID NOT NULL,
  "deliveryAgentProfileId" UUID NOT NULL,
  "vehicleType" "AgentVehicleType" NOT NULL,
  "ownershipType" "AgentVehicleOwnership" NOT NULL DEFAULT 'PERSONAL',
  "registrationNumber" VARCHAR(40) NOT NULL,
  "make" VARCHAR(100),
  "model" VARCHAR(100),
  "verificationStatus" "AgentVehicleVerification" NOT NULL DEFAULT 'PENDING',
  "verifiedAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "agent_vehicles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "agent_vehicles_registrationNumber_key" ON "agent_vehicles"("registrationNumber");
CREATE INDEX "agent_vehicles_deliveryAgentProfileId_isActive_idx" ON "agent_vehicles"("deliveryAgentProfileId", "isActive");
CREATE INDEX "agent_vehicles_verificationStatus_idx" ON "agent_vehicles"("verificationStatus");
ALTER TABLE "agent_vehicles" ADD CONSTRAINT "agent_vehicles_deliveryAgentProfileId_fkey"
  FOREIGN KEY ("deliveryAgentProfileId") REFERENCES "delivery_agent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "agent_shifts" (
  "id" UUID NOT NULL,
  "deliveryAgentProfileId" UUID NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "status" "AgentShiftStatus" NOT NULL DEFAULT 'SCHEDULED',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "agent_shifts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "agent_shifts_deliveryAgentProfileId_startsAt_idx" ON "agent_shifts"("deliveryAgentProfileId", "startsAt");
CREATE INDEX "agent_shifts_status_startsAt_idx" ON "agent_shifts"("status", "startsAt");
ALTER TABLE "agent_shifts" ADD CONSTRAINT "agent_shifts_deliveryAgentProfileId_fkey"
  FOREIGN KEY ("deliveryAgentProfileId") REFERENCES "delivery_agent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
