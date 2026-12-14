const { test, expect } = require("@playwright/test");

async function authenticate(page) {
  await page.route("**/api/v1/staff-auth/refresh", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ accessToken: "browser-test-access-token" }),
  }));
  await page.route("**/api/v1/staff-auth/me", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      staff: { id: "staff-e2e", email: "warehouse.manager@example.test", firstName: "Warehouse", lastName: "Manager", roles: [{ name: "MANAGER" }], permissions: ["purchasing.manage", "inventory.receive", "inventory.inspect", "inventory.putaway"] },
    }),
  }));
}

const warehouse = {
  id: "warehouse-1", code: "LAG-01", name: "Lagos Main Warehouse",
  locations: [
    { id: "receiving-1", code: "REC-01", name: "Receiving Bay", type: "RECEIVING" },
    { id: "quarantine-1", code: "QUAR-01", name: "Quarantine", type: "QUARANTINE" },
    { id: "storage-1", code: "ST-01", name: "Storage A", type: "STORAGE" },
  ],
};

test("purchase order creation persists through the purchasing API", async ({ page }) => {
  await authenticate(page);
  await page.route("**/api/v1/warehouse/purchase-orders", async route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.reference).toBe("PO-E2E-1001");
      expect(body.supplierId).toBe("supplier-1");
      expect(body.lines).toEqual([{ productVariantId: "variant-1", orderedQuantity: 4, unitCost: "12500" }]);
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ purchaseOrder: { id: "po-created" } }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ purchaseOrders: [] }) });
  });
  await page.route("**/api/v1/warehouse/suppliers", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ suppliers: [{ id: "supplier-1", name: "Test Supplier", code: "TEST", isActive: true, defaultCurrency: "NGN", paymentTerms: "Net 30" }] }),
  }));
  await page.route("**/api/v1/warehouse/purchase-order-variants", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ variants: [{ id: "variant-1", sku: "SKU-1", name: "Standard", product: { name: "Test Headphones" }, costPrice: "12500" }] }),
  }));
  await page.goto("/purchasing/orders");
  await page.getByRole("button", { name: "New purchase order" }).click();
  await page.getByLabel("PO reference").fill("PO-E2E-1001");
  await page.getByLabel("Supplier", { exact: true }).selectOption("supplier-1");
  await page.locator("select").nth(2).selectOption("variant-1");
  await page.getByLabel("Ordered quantity").fill("4");
  await page.getByLabel("Unit cost").fill("12500");
  await page.getByRole("button", { name: "Save draft purchase order" }).click();
  await expect(page.getByText("Draft purchase order created.")).toBeVisible();
});

test("supplier creation persists supplier city and state", async ({ page }) => {
  await authenticate(page);
  await page.route("**/api/v1/warehouse/suppliers?includeInactive=true", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ suppliers: [] }),
  }));
  let supplierBody;
  await page.route("**/api/v1/warehouse/suppliers", async route => {
    if (route.request().method() === "POST") {
      supplierBody = route.request().postDataJSON();
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ supplier: {
        id: "supplier-created", name: supplierBody.name, code: supplierBody.code, contactName: supplierBody.contactName,
        email: supplierBody.email, phone: supplierBody.phone, address: supplierBody.address,
        city: supplierBody.city, state: supplierBody.state, isActive: true,
      } }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ suppliers: [] }) });
  });
  await page.goto("/purchasing/suppliers");
  await page.getByRole("button", { name: "Add supplier" }).click();
  await page.getByLabel("Supplier name").fill("E2E Electronics Supply");
  await page.getByLabel("Contact person").fill("Ada Okafor");
  await page.getByLabel("Email address").fill("ada@supplier.example");
  await page.getByLabel("Phone number").fill("+2348012345678");
  await page.getByLabel("Supplier city").fill("Enugu");
  await page.getByLabel("State / region").fill("Enugu State");
  await page.getByRole("button", { name: "Add supplier", exact: true }).last().click();
  await expect(page.getByText("Supplier saved successfully.")).toBeVisible();
  expect(supplierBody).toMatchObject({ name: "E2E Electronics Supply", city: "Enugu", state: "Enugu State", defaultCurrency: "NGN" });
});

test("scan and receive records a real goods-receipt request", async ({ page }) => {
  await authenticate(page);
  await page.route("**/api/v1/warehouse/purchase-orders", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ purchaseOrders: [{
      id: "po-1", reference: "PO-RECEIVE-1", supplierName: "Test Supplier", status: "OPEN",
      lines: [{ id: "po-line-1", orderedQuantity: 10, unitCost: "1200", productVariant: { id: "variant-1", sku: "SKU-1", name: "Standard", product: { name: "Test Headphones", category: { requiresBatchTracking: true, requiresExpiryTracking: true, requiresSerialTracking: true } }, barcodes: [] } }],
    }] }),
  }));
  await page.route("**/api/v1/warehouse/warehouses", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ warehouses: [warehouse] }),
  }));
  await page.route("**/api/v1/warehouse/purchase-orders/po-1/scan*", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ product: { purchaseOrderLineId: "po-line-1", unitsPerPackage: 2, productName: "Test Headphones", variantName: "Standard" } }),
  }));
  let receivedBody;
  await page.route("**/api/v1/warehouse/purchase-orders/po-1/receipts", async route => {
    receivedBody = route.request().postDataJSON();
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ receipt: { receiptNumber: "GRN-E2E-1" } }) });
  });
  await page.goto("/scan-and-receive");
  await page.getByLabel("Purchase order").selectOption("po-1");
  await page.getByLabel("Goods receipt reference").fill("GRN-E2E-1");
  await page.getByPlaceholder("Scan or enter barcode").fill("1234567890123");
  await page.getByRole("button", { name: "Find product" }).click();
  await expect(page.getByText(/Test Headphones/).first()).toBeVisible();
  await page.getByPlaceholder("If required").fill("BATCH-E2E-1");
  await page.locator("input[type=date]").fill("2027-12-01");
  await page.getByLabel(/Accepted serial numbers/).fill("SERIAL-RCV-001\nSERIAL-RCV-002");
  await page.getByRole("button", { name: "Record goods receipt" }).click();
  await expect(page.getByText(/Goods receipt GRN-E2E-1 recorded/)).toBeVisible();
  expect(receivedBody.warehouseId).toBe("warehouse-1");
  expect(receivedBody.receivingLocationId).toBe("receiving-1");
  expect(receivedBody.quarantineLocationId).toBe("quarantine-1");
  expect(receivedBody.lines).toEqual([{ purchaseOrderLineId: "po-line-1", deliveredQuantity: 2, acceptedQuantity: 2, damagedQuantity: 0, batchNumber: "BATCH-E2E-1", expiryDate: "2027-12-01", acceptedSerialNumbers: ["SERIAL-RCV-001", "SERIAL-RCV-002"] }]);
});

test("goods inspection records accepted and rejected quantities against the receipt", async ({ page }) => {
  await authenticate(page);
  await page.route("**/api/v1/warehouse/goods-receipts", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ goodsReceipts: [{
      id: "receipt-1", receiptNumber: "GRN-E2E-2", receivedAt: new Date().toISOString(), warehouse: { name: warehouse.name },
      purchaseOrder: { reference: "PO-E2E-2", supplierName: "Test Supplier" }, inspections: [],
      lines: [{ id: "receipt-line-1", acceptedQuantity: 3, damagedQuantity: 0, deliveredQuantity: 3, purchaseOrderLine: { productVariant: { sku: "SKU-1", name: "Standard", product: { name: "Test Headphones", category: { requiresSerialTracking: true } } } }, serialUnits: [{ serialNumber: "SERIAL-001", status: "RECEIVING" }, { serialNumber: "SERIAL-002", status: "RECEIVING" }, { serialNumber: "SERIAL-003", status: "RECEIVING" }], inspectionLines: [] }],
    }] }),
  }));
  let inspectionBody;
  await page.route("**/api/v1/warehouse/goods-receipts/receipt-1/inspections", async route => {
    inspectionBody = route.request().postDataJSON();
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ inspection: { reference: "INS-E2E-2" } }) });
  });
  await page.goto("/inventory/inspection");
  await page.getByLabel("Inspect now").fill("3");
  await page.getByLabel("Accepted").fill("2");
  await page.getByLabel("Rejected").fill("1");
  await page.getByLabel("Rejection reason").fill("Damaged packaging");
  await page.getByLabel("Rejected serial numbers").fill("SERIAL-003");
  await page.getByLabel("Inspection reference").fill("INS-E2E-2");
  await page.getByRole("button", { name: "Record inspection" }).click();
  await expect(page.getByText(/Inspection INS-E2E-2 recorded/)).toBeVisible();
  expect(inspectionBody.lines).toEqual([{ goodsReceiptLineId: "receipt-line-1", inspectedQuantity: 3, acceptedQuantity: 2, rejectedQuantity: 1, reason: "Damaged packaging", rejectedSerialNumbers: ["SERIAL-003"] }]);
});

test("putaway moves inspection-cleared quantity into a storage location", async ({ page }) => {
  await authenticate(page);
  await page.route("**/api/v1/warehouse/putaway-tasks", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ putawayTasks: [{
      id: "putaway-1", reference: "PUT-E2E-1", eligibleQuantity: 3, movedQuantity: 0, status: "PENDING", warehouseId: warehouse.id,
      sourceLocation: { id: "receiving-1", code: "REC-01", name: "Receiving Bay" },
      goodsReceiptLine: { goodsReceipt: { receiptNumber: "GRN-E2E-3" }, purchaseOrderLine: { productVariant: { sku: "SKU-1", name: "Standard", product: { name: "Test Headphones" } } } },
    }] }),
  }));
  await page.route("**/api/v1/warehouse/warehouses", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ warehouses: [warehouse] }),
  }));
  let movementBody;
  await page.route("**/api/v1/warehouse/putaway-tasks/putaway-1/movements", async route => {
    movementBody = route.request().postDataJSON();
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ movement: { quantity: 3 } }) });
  });
  await page.goto("/inventory/putaway");
  await page.getByLabel("Destination").selectOption("storage-1");
  await page.getByLabel("Quantity").fill("3");
  await page.getByRole("button", { name: "Complete putaway" }).click();
  await expect(page.getByText("3 units moved into storage.")).toBeVisible();
  expect(movementBody).toMatchObject({ destinationLocationId: "storage-1", quantity: 3 });
  expect(movementBody.idempotencyKey).toBeTruthy();
});
