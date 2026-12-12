CREATE TABLE "customer_addresses" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "label" VARCHAR(80) NOT NULL,
  "fullName" VARCHAR(160) NOT NULL,
  "phone" VARCHAR(40) NOT NULL,
  "address" VARCHAR(500) NOT NULL,
  "city" VARCHAR(120) NOT NULL,
  "state" VARCHAR(120) NOT NULL,
  "postalCode" VARCHAR(24) NOT NULL,
  "nearestLandmark" VARCHAR(200),
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_addresses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "customer_addresses_userId_isDefault_createdAt_idx" ON "customer_addresses"("userId", "isDefault", "createdAt");
