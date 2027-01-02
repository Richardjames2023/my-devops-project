-- Durable courier shipment lifecycle, operation queue, and encrypted credential storage.
CREATE TYPE "TrackingReferenceSource" AS ENUM ('MANUAL', 'COURIER_API', 'COURIER_WEBHOOK');
CREATE TYPE "CourierShipmentStatus" AS ENUM (
  'REQUESTED',
  'CREATING',
  'CREATED',
  'CREATION_UNKNOWN',
  'RECONCILING',
  'CANCEL_PENDING',
  'CANCEL_UNKNOWN',
  'CANCELLED',
  'FAILED'
);
CREATE TYPE "CourierShipmentOperationType" AS ENUM ('CREATE', 'TRACK', 'CANCEL', 'RECONCILE');
CREATE TYPE "CourierShipmentOperationStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SUCCEEDED',
  'RETRY',
  'UNKNOWN',
  'DEAD'
);

ALTER TABLE "courier_providers"
  ADD COLUMN "configuration" JSONB;

ALTER TABLE "deliveries"
  ADD COLUMN "externalReferenceSource" "TrackingReferenceSource" NOT NULL DEFAULT 'MANUAL';

ALTER TABLE "packages"
  ADD COLUMN "trackingNumberSource" "TrackingReferenceSource" NOT NULL DEFAULT 'MANUAL';

CREATE TABLE "courier_provider_credentials" (
  "id" UUID NOT NULL,
  "providerCode" VARCHAR(64) NOT NULL,
  "encryptedCredentials" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "courier_provider_credentials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "courier_shipments" (
  "id" UUID NOT NULL,
  "deliveryId" UUID NOT NULL,
  "providerCode" VARCHAR(64) NOT NULL,
  "idempotencyKey" VARCHAR(191) NOT NULL,
  "providerShipmentReference" VARCHAR(191),
  "trackingNumber" VARCHAR(191),
  "trackingNumberSource" "TrackingReferenceSource",
  "trackingUrl" TEXT,
  "labelUrl" TEXT,
  "status" "CourierShipmentStatus" NOT NULL DEFAULT 'REQUESTED',
  "lastKnownRawStatus" VARCHAR(100),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "courier_shipments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "courier_shipment_operations" (
  "id" UUID NOT NULL,
  "shipmentId" UUID NOT NULL,
  "operation" "CourierShipmentOperationType" NOT NULL,
  "status" "CourierShipmentOperationStatus" NOT NULL DEFAULT 'PENDING',
  "requestKey" VARCHAR(191) NOT NULL,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" TIMESTAMP(3),
  "lockedBy" VARCHAR(64),
  "lastError" TEXT,
  "requestPayload" JSONB,
  "resultPayload" JSONB,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "courier_shipment_operations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "courier_provider_credentials_providerCode_key"
  ON "courier_provider_credentials"("providerCode");
CREATE UNIQUE INDEX "courier_shipments_idempotencyKey_key"
  ON "courier_shipments"("idempotencyKey");
CREATE UNIQUE INDEX "courier_shipments_providerCode_providerShipmentReference_key"
  ON "courier_shipments"("providerCode", "providerShipmentReference");
CREATE INDEX "courier_shipments_deliveryId_createdAt_idx"
  ON "courier_shipments"("deliveryId", "createdAt");
CREATE INDEX "courier_shipments_providerCode_status_updatedAt_idx"
  ON "courier_shipments"("providerCode", "status", "updatedAt");
CREATE INDEX "courier_shipments_trackingNumber_idx"
  ON "courier_shipments"("trackingNumber");
CREATE UNIQUE INDEX "courier_shipment_operations_requestKey_key"
  ON "courier_shipment_operations"("requestKey");
CREATE INDEX "courier_shipment_operations_status_availableAt_createdAt_idx"
  ON "courier_shipment_operations"("status", "availableAt", "createdAt");
CREATE INDEX "courier_shipment_operations_shipmentId_createdAt_idx"
  ON "courier_shipment_operations"("shipmentId", "createdAt");

ALTER TABLE "courier_provider_credentials"
  ADD CONSTRAINT "courier_provider_credentials_providerCode_fkey"
  FOREIGN KEY ("providerCode") REFERENCES "courier_providers"("code")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "courier_shipments"
  ADD CONSTRAINT "courier_shipments_deliveryId_fkey"
  FOREIGN KEY ("deliveryId") REFERENCES "deliveries"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "courier_shipments_providerCode_fkey"
  FOREIGN KEY ("providerCode") REFERENCES "courier_providers"("code")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "courier_shipment_operations"
  ADD CONSTRAINT "courier_shipment_operations_shipmentId_fkey"
  FOREIGN KEY ("shipmentId") REFERENCES "courier_shipments"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
