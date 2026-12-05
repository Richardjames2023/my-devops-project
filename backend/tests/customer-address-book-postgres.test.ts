import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
if (new URL(databaseUrl).pathname !== "/shop_db_test") {
  throw new Error("Customer address tests may only use shop_db_test");
}
process.env.DATABASE_URL = databaseUrl;

const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const database = await import("../src/infrastructure/prisma/client");
const service = await import("../src/modules/customer-profile/customer-address.service");

const customerIds = [randomUUID(), randomUUID()];
const addressInput = (label: string) => ({
  label,
  fullName: "Address Test Customer",
  phone: "+2348000000000",
  address: "1 Test Street",
  city: "Abuja",
  state: "FCT",
  postalCode: "900001",
  nearestLandmark: "Test landmark",
});

describe("PostgreSQL customer address book", () => {
  beforeAll(async () => {
    const result = await pool.query("SELECT current_database() AS name");
    if (result.rows[0]?.name !== "shop_db_test") {
      throw new Error("Customer address tests connected to the wrong database");
    }

    for (const [index, id] of customerIds.entries()) {
      await pool.query(
        `INSERT INTO users
         (id,email,"passwordHash","firstName","lastName","createdAt","updatedAt")
         VALUES ($1,$2,'test','Address','Customer',NOW(),NOW())`,
        [id, `address-${index}-${id}@example.test`],
      );
    }
  });

  afterEach(async () => {
  await pool.query(
    'DELETE FROM customer_addresses WHERE "userId" = ANY($1::uuid[])',
    [customerIds],
  );
});

  afterAll(async () => {
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [customerIds]);
    await database.disconnectDatabase();
    await pool.end();
  });

  it("persists addresses and maintains one default, including reassignment after deletion", async () => {
    const [customerId] = customerIds;
    if (!customerId) throw new Error("Missing test customer");

    const first = await service.createCustomerAddress(customerId, addressInput("Home"));
    expect(first.isDefault).toBe(true);

    const second = await service.createCustomerAddress(customerId, addressInput("Office"));
    expect(second.isDefault).toBe(false);

    const updated = await service.updateCustomerAddress(
      customerId,
      second.id,
      { ...addressInput("Office"), isDefault: true },
    );
    expect(updated.isDefault).toBe(true);

    const listed = await service.listCustomerAddresses(customerId);
    expect(listed).toHaveLength(2);
    expect(listed.filter((address) => address.isDefault)).toHaveLength(1);
    expect(listed[0]?.id).toBe(second.id);

    await expect(service.deleteCustomerAddress(customerId, second.id))
      .resolves.toEqual({ deleted: true });

    const remaining = await service.listCustomerAddresses(customerId);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({ id: first.id, isDefault: true });
  });

  it("does not expose or allow mutation of another customer's address", async () => {
    const [ownerId, otherCustomerId] = customerIds;
    if (!ownerId || !otherCustomerId) throw new Error("Missing test customers");

    const address = await service.createCustomerAddress(ownerId, addressInput("Private"));
    await expect(service.listCustomerAddresses(otherCustomerId)).resolves.toEqual([]);

    await expect(
      service.updateCustomerAddress(otherCustomerId, address.id, {
        ...addressInput("Hijack"),
        isDefault: true,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });

    await expect(
      service.deleteCustomerAddress(otherCustomerId, address.id),
    ).rejects.toMatchObject({ statusCode: 404 });

    await expect(service.listCustomerAddresses(ownerId))
      .resolves.toMatchObject([{ id: address.id, label: "Private" }]);
  });
});
