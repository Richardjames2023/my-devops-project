-- Hybrid delivery channel, courier provider registry, and durable tracking events.
CREATE TYPE "DeliveryChannel" AS ENUM ('INTERNAL', 'EXTERNAL');

ALTER TABLE "deliveries"
  ADD COLUMN "channel" "DeliveryChannel" NOT NULL DEFAULT 'INTERNAL',
  ADD COLUMN "providerCode" VARCHAR(64);

CREATE TABLE "courier_providers" (
  "id" UUID NOT NULL,
  "code" VARCHAR(64) NOT NULL,
  "displayName" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "coverageAreas" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "supportsWebhooks" BOOLEAN NOT NULL DEFAULT false,
  "supportsLiveTrack" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "courier_providers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "delivery_tracking_events" (
  "id" UUID NOT NULL,
  "deliveryId" UUID NOT NULL,
  "source" VARCHAR(32) NOT NULL,
  "externalEventId" VARCHAR(191),
  "deduplicationKey" VARCHAR(191),
  "rawStatus" VARCHAR(100) NOT NULL,
  "normalizedStatus" "DeliveryStatus",
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "location" JSONB,
  "payload" JSONB,
  CONSTRAINT "delivery_tracking_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "courier_providers_code_key" ON "courier_providers"("code");
CREATE INDEX "courier_providers_isActive_idx" ON "courier_providers"("isActive");
CREATE UNIQUE INDEX "delivery_tracking_events_deduplicationKey_key" ON "delivery_tracking_events"("deduplicationKey");
CREATE UNIQUE INDEX "delivery_tracking_events_deliveryId_source_externalEventId_key"
  ON "delivery_tracking_events"("deliveryId", "source", "externalEventId");
CREATE INDEX "delivery_tracking_events_deliveryId_occurredAt_idx"
  ON "delivery_tracking_events"("deliveryId", "occurredAt");
CREATE INDEX "delivery_tracking_events_source_receivedAt_idx"
  ON "delivery_tracking_events"("source", "receivedAt");
CREATE INDEX "delivery_tracking_events_normalizedStatus_idx"
  ON "delivery_tracking_events"("normalizedStatus");
CREATE INDEX "deliveries_channel_status_idx" ON "deliveries"("channel", "status");
CREATE INDEX "deliveries_providerCode_idx" ON "deliveries"("providerCode");

ALTER TABLE "deliveries"
  ADD CONSTRAINT "deliveries_providerCode_fkey"
  FOREIGN KEY ("providerCode") REFERENCES "courier_providers"("code")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "delivery_tracking_events"
  ADD CONSTRAINT "delivery_tracking_events_deliveryId_fkey"
  FOREIGN KEY ("deliveryId") REFERENCES "deliveries"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
