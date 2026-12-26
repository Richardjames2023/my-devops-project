import { randomUUID } from "node:crypto";
import { Prisma, type NotificationCategory } from "@prisma/client";
import prisma from "../../infrastructure/prisma/client";
import { logger } from "../../config/logger";

const BATCH_SIZE = 25;
const LEASE_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const MAX_BACKOFF_MS = 60 * 60 * 1000;

type OutboxEvent = {
  id: string;
  eventType: string;
  aggregateId: string;
  payload: Prisma.JsonValue;
  attemptCount: number;
};

type Draft = {
  recipientType: "CUSTOMER" | "STAFF" | "DELIVERY_AGENT";
  customerUserId: string | null;
  staffAccountId: string | null;
  deliveryAgentAccountId?: string | null;
  recipientEmail: string;
  category: NotificationCategory;
  title: string;
  body: string;
  actionUrl: string;
  metadata: Prisma.InputJsonObject;
  templateKey: string;
  templateData: Prisma.InputJsonObject;
};

type Policy = {
  category: NotificationCategory;
  inAppMandatory: boolean;
  emailMode: "DISABLED" | "GUEST_TRANSACTIONAL" | "MANDATORY";
};

export function getNotificationEventPolicy(eventType: string): Policy {
  switch (eventType) {
    // Payment confirmation is a transactional receipt and is sent on both channels.
    case "payment.succeeded":
    case "payment.reconciliation_required":
      return { category: "PAYMENT", inAppMandatory: true, emailMode: "MANDATORY" };
    case "delivery.assigned":
    case "delivery.cancelled":
      return { category: "DELIVERY", inAppMandatory: true, emailMode: "DISABLED" };
    case "delivery.delivered":
    case "delivery.progress":
      return { category: "DELIVERY", inAppMandatory: false, emailMode: "DISABLED" };
    case "delivery.exception":
      return { category: "DELIVERY", inAppMandatory: true, emailMode: "MANDATORY" };
    case "staff.security_event":
      return { category: "SECURITY", inAppMandatory: true, emailMode: "MANDATORY" };
    case "order.created":
      // Registered customers receive an inbox notification; guests receive the
      // transactional confirmation email because they have no inbox identity.
      return { category: "ORDER", inAppMandatory: false, emailMode: "GUEST_TRANSACTIONAL" };
    case "return.requested":
    case "return.received":
    case "return.reviewed":
    case "return.inspection_completed":
      return { category: "RETURN", inAppMandatory: false, emailMode: "DISABLED" };
    case "refund.succeeded":
    case "refund.failed":
      return { category: "REFUND", inAppMandatory: false, emailMode: "DISABLED" };
    case "warranty.claim.created":
      return { category: "WARRANTY", inAppMandatory: false, emailMode: "DISABLED" };
    case "refund.needs_attention":
      return { category: "REFUND", inAppMandatory: true, emailMode: "MANDATORY" };
    case "inventory.low_stock":
      return { category: "INVENTORY", inAppMandatory: false, emailMode: "DISABLED" };
    case "chat.handoff_requested":
    case "chat.waiting_staff_escalation":
      return { category: "STAFF", inAppMandatory: true, emailMode: "DISABLED" };
    case "chat.waiting_customer_update":
      return { category: "ACCOUNT", inAppMandatory: true, emailMode: "DISABLED" };
    default:
      throw new Error("Unsupported notification event type: " + eventType);
  }
}

function payloadNumber(payload: Prisma.JsonValue, key: string): number | null {
  if (!payload || Array.isArray(payload) || typeof payload !== "object") return null;
  const value = payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function payloadString(payload: Prisma.JsonValue, key: string): string | null {
  if (!payload || Array.isArray(payload) || typeof payload !== "object") return null;
  const value = payload[key];
  return typeof value === "string" && value.trim() ? value : null;
}

async function resolveDrafts(tx: Prisma.TransactionClient, event: OutboxEvent): Promise<Draft[]> {
  const policy = getNotificationEventPolicy(event.eventType);

  if (event.eventType === "order.created") {
    const orderId = payloadString(event.payload, "orderId") ?? event.aggregateId;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { user: { select: { id: true, email: true } } },
    });
    if (!order) throw new Error("Order not found for notification event: " + orderId);

    const drafts: Draft[] = [];
    const customerEmail = order.user?.email ?? order.customerEmail;
    if (customerEmail) {
      const customerId = order.user?.id ?? null;
      const title = "Your order has been placed";
      const body = "Your order " + order.orderNumber + " has been placed successfully.";
      const actionUrl = customerId ? "/account/orders/" + order.id : "/orders/guest";
      drafts.push({
        recipientType: "CUSTOMER", customerUserId: customerId, staffAccountId: null,
        recipientEmail: customerEmail, category: policy.category, title, body, actionUrl,
        metadata: { orderId: order.id, orderNumber: order.orderNumber },
        templateKey: "customer.order-created",
        templateData: { orderNumber: order.orderNumber, actionUrl },
      });
    }

    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: {
                    permission: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const title = "New order received";
    const body = "Order " + order.orderNumber + " has been placed and is awaiting processing.";
    const actionUrl = "/staff/orders/" + order.id;
    for (const account of staff.filter((item) => item.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "orders.manage"),
    ))) {
      drafts.push({
        recipientType: "STAFF", customerUserId: null, staffAccountId: account.id,
        recipientEmail: account.email, category: policy.category, title, body, actionUrl,
        metadata: { orderId: order.id, orderNumber: order.orderNumber },
        templateKey: "staff.new-order-received",
        templateData: { orderNumber: order.orderNumber, actionUrl },
      });
    }
    return drafts;
  }

  if (event.eventType === "return.requested") {
    const returnRequestId = payloadString(event.payload, "returnRequestId") ?? event.aggregateId;
    const returnRequest = await tx.returnRequest.findUnique({
      where: { id: returnRequestId },
      include: {
        order: { select: { id: true, orderNumber: true } },
        user: { select: { id: true, email: true } },
      },
    });
    if (!returnRequest) throw new Error("Return request not found for notification event: " + returnRequestId);

    const drafts: Draft[] = [];
    if (returnRequest.user) {
      const title = "Return request received";
      const body = "Your return request for order " + returnRequest.order.orderNumber + " has been received.";
      const actionUrl = "/account/returns/" + returnRequest.id;
      drafts.push({
        recipientType: "CUSTOMER", customerUserId: returnRequest.user.id, staffAccountId: null,
        recipientEmail: returnRequest.user.email, category: policy.category, title, body, actionUrl,
        metadata: { returnRequestId: returnRequest.id, orderId: returnRequest.order.id, orderNumber: returnRequest.order.orderNumber },
        templateKey: "customer.return-request-received",
        templateData: { orderNumber: returnRequest.order.orderNumber, actionUrl },
      });
    }

    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: {
                    permission: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const title = "Return request requires review";
    const body = "A return request for order " + returnRequest.order.orderNumber + " is awaiting review.";
    const actionUrl = "/staff/returns/" + returnRequest.id;
    for (const account of staff.filter((item) => item.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "returns.manage"),
    ))) {
      drafts.push({
        recipientType: "STAFF", customerUserId: null, staffAccountId: account.id,
        recipientEmail: account.email, category: policy.category, title, body, actionUrl,
        metadata: { returnRequestId: returnRequest.id, orderId: returnRequest.order.id, orderNumber: returnRequest.order.orderNumber },
        templateKey: "staff.return-request-received",
        templateData: { orderNumber: returnRequest.order.orderNumber, actionUrl },
      });
    }
    return drafts;
  }

  if (event.eventType === "return.reviewed" || event.eventType === "return.inspection_completed") {
    const returnRequestId = payloadString(event.payload, "returnRequestId") ?? event.aggregateId;
    const returnRequest = await tx.returnRequest.findUnique({
      where: { id: returnRequestId },
      include: {
        order: { select: { id: true, orderNumber: true } },
        user: { select: { id: true, email: true } },
      },
    });
    if (!returnRequest) throw new Error("Return request not found for lifecycle notification: " + returnRequestId);
    if (!returnRequest.user) return [];

    const reviewedStatus = payloadString(event.payload, "status");
    const isInspection = event.eventType === "return.inspection_completed";
    const title = isInspection
      ? "Return inspection completed"
      : reviewedStatus === "APPROVED" ? "Return request approved" : "Return request declined";
    const body = isInspection
      ? "Inspection of the returned items for order " + returnRequest.order.orderNumber + " is complete."
      : reviewedStatus === "APPROVED"
        ? "Your return request for order " + returnRequest.order.orderNumber + " has been approved."
        : "Your return request for order " + returnRequest.order.orderNumber + " has been declined.";
    const actionUrl = "/account/returns/" + returnRequest.id;
    return [{
      recipientType: "CUSTOMER", customerUserId: returnRequest.user.id, staffAccountId: null,
      recipientEmail: returnRequest.user.email, category: policy.category, title, body, actionUrl,
      metadata: { returnRequestId: returnRequest.id, orderId: returnRequest.order.id, orderNumber: returnRequest.order.orderNumber, ...(reviewedStatus ? { status: reviewedStatus } : {}) },
      templateKey: isInspection ? "customer.return-inspection-completed" : "customer.return-reviewed",
      templateData: { orderNumber: returnRequest.order.orderNumber, actionUrl, ...(reviewedStatus ? { status: reviewedStatus } : {}) },
    }];
  }

  if (event.eventType === "return.received") {
    const returnRequestId = payloadString(event.payload, "returnRequestId") ?? event.aggregateId;
    const returnRequest = await tx.returnRequest.findUnique({
      where: { id: returnRequestId },
      include: { order: { select: { id: true, orderNumber: true } } },
    });
    if (!returnRequest) throw new Error("Return request not found for inspection notification: " + returnRequestId);

    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: {
                    permission: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const title = "Returned items ready for inspection";
    const body = "The return for order " + returnRequest.order.orderNumber + " has been received and is awaiting inspection.";
    const actionUrl = "/staff/returns/" + returnRequest.id + "/inspection";
    return staff.filter((item) => item.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "returns.manage"),
    )).map((account) => ({
      recipientType: "STAFF" as const, customerUserId: null, staffAccountId: account.id,
      recipientEmail: account.email, category: policy.category, title, body, actionUrl,
      metadata: { returnRequestId: returnRequest.id, orderId: returnRequest.order.id, orderNumber: returnRequest.order.orderNumber },
      templateKey: "staff.return-received-for-inspection",
      templateData: { orderNumber: returnRequest.order.orderNumber, actionUrl },
    }));
  }

  if (event.eventType === "warranty.claim.created") {
    const warrantyClaimId = payloadString(event.payload, "warrantyClaimId") ?? event.aggregateId;
    const claim = await tx.warrantyClaim.findUnique({
      where: { id: warrantyClaimId },
      include: {
        user: { select: { id: true, email: true } },
        orderItem: {
          select: {
            productName: true,
            variantName: true,
            order: { select: { id: true, orderNumber: true } },
          },
        },
      },
    });
    if (!claim) throw new Error("Warranty claim not found for notification event: " + warrantyClaimId);

    const drafts: Draft[] = [];
    if (claim.user) {
      const title = "Warranty claim received";
      const body = "Your warranty claim " + claim.claimNumber + " has been received.";
      const actionUrl = "/account/warranty-claims/" + claim.id;
      drafts.push({
        recipientType: "CUSTOMER", customerUserId: claim.user.id, staffAccountId: null,
        recipientEmail: claim.user.email, category: policy.category, title, body, actionUrl,
        metadata: { warrantyClaimId: claim.id, orderId: claim.orderItem.order.id, orderNumber: claim.orderItem.order.orderNumber },
        templateKey: "customer.warranty-claim-received",
        templateData: { claimNumber: claim.claimNumber, productName: claim.orderItem.productName, actionUrl },
      });
    }

    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: {
                    permission: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const title = "Warranty claim requires review";
    const body = "Warranty claim " + claim.claimNumber + " for " + claim.orderItem.productName + " is awaiting review.";
    const actionUrl = "/staff/warranty-claims/" + claim.id;
    for (const account of staff.filter((item) => item.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "warranty.manage"),
    ))) {
      drafts.push({
        recipientType: "STAFF", customerUserId: null, staffAccountId: account.id,
        recipientEmail: account.email, category: policy.category, title, body, actionUrl,
        metadata: { warrantyClaimId: claim.id, orderId: claim.orderItem.order.id, orderNumber: claim.orderItem.order.orderNumber },
        templateKey: "staff.warranty-claim-received",
        templateData: { claimNumber: claim.claimNumber, productName: claim.orderItem.productName, actionUrl },
      });
    }
    return drafts;
  }

  if (event.eventType === "inventory.low_stock") {
    const inventoryId = payloadString(event.payload, "inventoryId") ?? event.aggregateId;
    const inventory = await tx.inventory.findUnique({
      where: { id: inventoryId },
      include: { productVariant: { include: { product: true } } },
    });
    if (!inventory) throw new Error("Inventory not found for low-stock event: " + inventoryId);

    const availableQuantity = payloadNumber(event.payload, "availableQuantity")
      ?? inventory.quantity - inventory.reservedQuantity - inventory.quarantineQuantity;
    const lowStockThreshold = payloadNumber(event.payload, "lowStockThreshold")
      ?? inventory.lowStockThreshold;
    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: {
                    permission: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const productName = inventory.productVariant.product.name;
    const sku = inventory.productVariant.sku;
    const title = "Low stock alert";
    const body = productName + " (" + sku + ") has " + availableQuantity + " available units, at or below its threshold of " + lowStockThreshold + ".";
    const actionUrl = "/staff/inventory/" + inventory.id;
    return staff.filter((item) => item.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "inventory.manage"),
    )).map((account) => ({
      recipientType: "STAFF" as const, customerUserId: null, staffAccountId: account.id,
      recipientEmail: account.email, category: policy.category, title, body, actionUrl,
      metadata: { inventoryId: inventory.id, productName, sku, availableQuantity, lowStockThreshold },
      templateKey: "staff.inventory-low-stock",
      templateData: {
        productName, sku, availableQuantity: String(availableQuantity),
        lowStockThreshold: String(lowStockThreshold), actionUrl,
      },
    }));
  }

  if (event.eventType === "refund.succeeded" || event.eventType === "refund.failed") {
    const refundId = payloadString(event.payload, "refundId") ?? event.aggregateId;
    const refund = await tx.refund.findUnique({
      where: { id: refundId },
      include: {
        order: { include: { user: { select: { id: true, email: true } } } },
      },
    });
    if (!refund) throw new Error("Refund not found for customer notification: " + refundId);
    const user = refund.order.user;
    if (!user) return [];

    const succeeded = event.eventType === "refund.succeeded";
    const title = succeeded ? "Refund completed" : "Refund unsuccessful";
    const body = succeeded
      ? "Your refund for order " + refund.order.orderNumber + " has been completed."
      : "Your refund for order " + refund.order.orderNumber + " was unsuccessful. Our team will review the next steps.";
    const actionUrl = "/account/orders/" + refund.orderId;
    return [{
      recipientType: "CUSTOMER", customerUserId: user.id, staffAccountId: null,
      recipientEmail: user.email, category: policy.category, title, body, actionUrl,
      metadata: { refundId: refund.id, orderId: refund.orderId, orderNumber: refund.order.orderNumber, status: refund.status },
      templateKey: succeeded ? "customer.refund-succeeded" : "customer.refund-failed",
      templateData: { refundReference: refund.reference, orderNumber: refund.order.orderNumber, actionUrl },
    }];
  }

  if (event.eventType === "refund.needs_attention") {
    const refundId = payloadString(event.payload, "refundId") ?? event.aggregateId;
    const refund = await tx.refund.findUnique({
      where: { id: refundId },
      include: { order: { select: { id: true, orderNumber: true } } },
    });
    if (!refund) throw new Error("Refund not found for notification event: " + refundId);

    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: {
                    permission: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const title = "Refund requires manual attention";
    const body = "Refund " + refund.reference + " for order " + refund.order.orderNumber + " requires manual attention.";
    const actionUrl = "/staff/refunds/" + refund.id;
    return staff.filter((item) => item.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "refunds.manage"),
    )).map((account) => ({
      recipientType: "STAFF" as const, customerUserId: null, staffAccountId: account.id,
      recipientEmail: account.email, category: policy.category, title, body, actionUrl,
      metadata: { refundId: refund.id, orderId: refund.order.id, orderNumber: refund.order.orderNumber },
      templateKey: "staff.refund-needs-attention",
      templateData: { refundReference: refund.reference, orderNumber: refund.order.orderNumber, actionUrl },
    }));
  }

  if (event.eventType === "payment.succeeded") {
    const paymentId = payloadString(event.payload, "paymentId") ?? event.aggregateId;
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { order: { include: { user: { select: { id: true, email: true } } } } },
    });
    if (!payment) throw new Error("Payment not found for notification event: " + paymentId);
    const user = payment.order.user;
    const recipientEmail = user?.email ?? payment.order.customerEmail;
    if (!recipientEmail) return [];
    const title = "Payment successful";
    const body = "Payment for order " + payment.order.orderNumber + " was received successfully.";
    const actionUrl = user ? "/account/orders/" + payment.orderId : "/orders/guest";
    return [{
      recipientType: "CUSTOMER", customerUserId: user?.id ?? null, staffAccountId: null,
      recipientEmail, category: policy.category, title, body, actionUrl,
      metadata: { paymentId: payment.id, orderId: payment.orderId, orderNumber: payment.order.orderNumber },
      templateKey: "customer.payment-succeeded",
      templateData: {
        title, body, actionUrl, paymentId: payment.id, orderId: payment.orderId,
        orderNumber: payment.order.orderNumber, amount: payment.amount.toString(), currency: payment.currency,
      },
    }];
  }

  if (event.eventType === "payment.reconciliation_required") {
    const paymentId = payloadString(event.payload, "paymentId") ?? event.aggregateId;
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { order: { select: { id: true, orderNumber: true } } },
    });
    if (!payment) throw new Error("Payment not found for reconciliation notification: " + paymentId);
    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
        select: {
          role: {
            select: {
              permissions: {
                select: {
                  permission: {
                    select: { name: true },
                  },
                },
              },
            },
          },
        },
      },
      },
    });
    const title = "Payment requires manual review";
    const body = "Payment for order " + payment.order.orderNumber + " requires reconciliation.";
    const actionUrl = "/staff/payments/" + payment.id;
    return staff.filter((account) => account.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "payments.manage"),
    )).map((account) => ({
      recipientType: "STAFF" as const, customerUserId: null, staffAccountId: account.id,
      recipientEmail: account.email, category: policy.category, title, body, actionUrl,
      metadata: { paymentId: payment.id, orderId: payment.order.id, orderNumber: payment.order.orderNumber },
      templateKey: "staff.payment-reconciliation-required",
      templateData: { title, body, actionUrl, paymentId: payment.id, orderId: payment.order.id, orderNumber: payment.order.orderNumber },
    }));
  }

  if (event.eventType === "delivery.assigned") {
    const deliveryId = payloadString(event.payload, "deliveryId") ?? event.aggregateId;
    const assignedAgentId = payloadString(event.payload, "assignedDeliveryAgentAccountId");
    const previousAgentId = payloadString(event.payload, "previousDeliveryAgentAccountId");
    if (!assignedAgentId) throw new Error("Delivery assignment notification is missing assignedDeliveryAgentAccountId");

    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: {
        assignedDeliveryAgent: { select: { id: true, email: true, firstName: true, lastName: true } },
        package: { include: { fulfillment: { include: { order: { select: { id: true, orderNumber: true } } } } } },
      },
    });
    if (!delivery) throw new Error("Delivery not found for assignment notification: " + deliveryId);
    if (!delivery.assignedDeliveryAgent || delivery.assignedDeliveryAgent.id !== assignedAgentId) return [];

    const order = delivery.package.fulfillment.order;
    const drafts: Draft[] = [{
      recipientType: "DELIVERY_AGENT", customerUserId: null, staffAccountId: null,
      deliveryAgentAccountId: assignedAgentId, recipientEmail: delivery.assignedDeliveryAgent.email,
      category: policy.category, title: "New delivery assigned",
      body: "Order " + order.orderNumber + " has been assigned to you.",
      actionUrl: "/delivery-agent?deliveryId=" + delivery.id,
      metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber },
      templateKey: "delivery-agent.delivery-assigned",
      templateData: { orderNumber: order.orderNumber, actionUrl: "/delivery-agent?deliveryId=" + delivery.id },
    }];

    if (previousAgentId && previousAgentId !== assignedAgentId) {
      const previousAgent = await tx.deliveryAgentAccount.findUnique({
        where: { id: previousAgentId }, select: { id: true, email: true, status: true },
      });
      if (previousAgent?.status === "ACTIVE") {
        drafts.push({
          recipientType: "DELIVERY_AGENT", customerUserId: null, staffAccountId: null,
          deliveryAgentAccountId: previousAgent.id, recipientEmail: previousAgent.email,
          category: policy.category, title: "Delivery reassigned",
          body: "Order " + order.orderNumber + " has been reassigned to another delivery partner.",
          actionUrl: "/delivery-agent",
          metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber, reassigned: true },
          templateKey: "delivery-agent.delivery-reassigned",
          templateData: { orderNumber: order.orderNumber, actionUrl: "/delivery-agent" },
        });
      }
    }
    return drafts;
  }

  if (event.eventType === "delivery.progress") {
    const deliveryId = payloadString(event.payload, "deliveryId") ?? event.aggregateId;
    const status = payloadString(event.payload, "status");
    if (!status || !["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(status)) {
      throw new Error("Delivery progress notification has an unsupported status");
    }
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: {
        assignedDeliveryAgent: { select: { id: true, email: true } },
        package: {
          include: {
            fulfillment: {
              include: {
                order: {
                  include: {
                    user: {
                      select: { id: true, email: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!delivery) throw new Error("Delivery not found for progress notification: " + deliveryId);
    const order = delivery.package.fulfillment.order;
    const messages: Record<string, { title: string; body: string }> = {
      PICKED_UP: { title: "Package picked up", body: "The package for order " + order.orderNumber + " has been picked up." },
      IN_TRANSIT: { title: "Delivery in transit", body: "The delivery for order " + order.orderNumber + " is now in transit." },
      OUT_FOR_DELIVERY: { title: "Arrived at destination", body: "The delivery for order " + order.orderNumber + " is out for delivery at the destination." },
    };
    const message = messages[status];
    if (!message) throw new Error("Delivery progress notification has no message for status: " + status);
    const drafts: Draft[] = [];
    if (order.user) {
      const title = status === "PICKED_UP" ? "Your order has been picked up"
        : status === "IN_TRANSIT" ? "Your order is on the way" : "Your order is out for delivery";
      const body = status === "PICKED_UP"
        ? "Your order " + order.orderNumber + " has been picked up by the delivery team."
        : status === "IN_TRANSIT" ? "Your order " + order.orderNumber + " is now in transit."
        : "Your order " + order.orderNumber + " is out for delivery.";
      const actionUrl = "/account/orders/" + order.id;
      drafts.push({
        recipientType: "CUSTOMER", customerUserId: order.user.id, staffAccountId: null,
        recipientEmail: order.user.email, category: policy.category, title, body, actionUrl,
        metadata: { deliveryId: delivery.id, packageId: delivery.packageId, orderId: order.id, orderNumber: order.orderNumber, status },
        templateKey: "customer.delivery-progress", templateData: { orderNumber: order.orderNumber, status, actionUrl },
      });
    }
    if (delivery.assignedDeliveryAgent) {
      drafts.push({
        recipientType: "DELIVERY_AGENT", customerUserId: null, staffAccountId: null,
        deliveryAgentAccountId: delivery.assignedDeliveryAgent.id,
        recipientEmail: delivery.assignedDeliveryAgent.email, category: policy.category,
        title: message.title, body: message.body,
        actionUrl: "/delivery-agent?deliveryId=" + delivery.id,
        metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber, status },
        templateKey: "delivery-agent.delivery-progress",
        templateData: { orderNumber: order.orderNumber, status, actionUrl: "/delivery-agent?deliveryId=" + delivery.id },
      });
    }
    return drafts;
  }

  if (event.eventType === "delivery.exception") {
    const deliveryId = payloadString(event.payload, "deliveryId") ?? event.aggregateId;
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: {
        package: {
          include: {
            fulfillment: {
              include: {
                order: { include: { user: { select: { id: true, email: true } } } },
              },
            },
          },
        },
      },
    });
    if (!delivery) throw new Error("Delivery not found for exception notification: " + deliveryId);

    const order = delivery.package.fulfillment.order;
    const user = order.user;
    const customerEmail = user?.email ?? order.customerEmail;
    const drafts: Draft[] = [];

    if (customerEmail) {
      const title = "Delivery issue with your order";
      const body = "Delivery for order " + order.orderNumber + " has encountered an issue. Our team is working to resolve it.";
      const actionUrl = user ? "/account/orders/" + order.id : "/orders/guest";
      drafts.push({
        recipientType: "CUSTOMER", customerUserId: user?.id ?? null, staffAccountId: null,
        recipientEmail: customerEmail, category: policy.category, title, body, actionUrl,
        metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber },
        templateKey: "customer.delivery-exception",
        templateData: { orderNumber: order.orderNumber, actionUrl },
      });
    }

    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: { permission: { select: { name: true } } },
                },
              },
            },
          },
        },
      },
    });
    const title = "Delivery exception requires attention";
    const body = "Delivery for order " + order.orderNumber + " has entered FAILED status and requires follow-up.";
    const actionUrl = "/staff/deliveries/" + delivery.id;
    drafts.push(...staff.filter((account) => account.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "deliveries.manage"),
    )).map((account) => ({
      recipientType: "STAFF" as const, customerUserId: null, staffAccountId: account.id,
      recipientEmail: account.email, category: policy.category, title, body, actionUrl,
      metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber },
      templateKey: "staff.delivery-exception",
      templateData: { orderNumber: order.orderNumber, actionUrl },
    })));
    return drafts;
  }

  if (event.eventType === "staff.security_event") {
    const actorId = payloadString(event.payload, "actorStaffAccountId");
    const targetId = payloadString(event.payload, "targetStaffAccountId");
    const action = payloadString(event.payload, "action");
    if (!actorId || !targetId || !action) {
      throw new Error("Staff security event is missing actor, target, or action");
    }

    const [actor, target, staff] = await Promise.all([
      tx.staffAccount.findUnique({ where: { id: actorId }, select: { email: true } }),
      tx.staffAccount.findUnique({ where: { id: targetId }, select: { email: true } }),
      tx.staffAccount.findMany({
        where: { status: "ACTIVE", id: { not: actorId } },
        select: {
          id: true, email: true,
          roles: {
            select: {
              role: {
                select: {
                  permissions: {
                    select: { permission: { select: { name: true } } },
                  },
                },
              },
            },
          },
        },
      }),
    ]);
    if (!target) throw new Error("Target staff account not found for security event: " + targetId);
    const drafts = staff.filter((account) => account.roles.some(({ role }) =>
      role.permissions.some(({ permission }) =>
        permission.name === "staff.manage" || permission.name === "audit_logs.read",
      ),
    )).map((account) => {
      const title = "Staff security change";
      const body = action + " was performed for " + target.email + (actor ? " by " + actor.email : "") + ".";
      const actionUrl = "/staff/accounts/" + targetId;
      return {
        recipientType: "STAFF" as const, customerUserId: null, staffAccountId: account.id,
        recipientEmail: account.email, category: policy.category, title, body, actionUrl,
        metadata: { actorStaffAccountId: actorId, targetStaffAccountId: targetId, action },
        templateKey: "staff.security-event",
        templateData: { action, targetEmail: target.email, actorEmail: actor?.email ?? "An administrator", actionUrl },
      };
    });
    return drafts;
  }

  if (event.eventType === "chat.handoff_requested") {
    const conversationId = payloadString(event.payload, "conversationId") ?? event.aggregateId;
    const conversation = await tx.chatConversation.findUnique({
      where: { id: conversationId },
      select: { id: true },
    });
    if (!conversation) {
      throw new Error("Chat conversation not found for handoff notification: " + conversationId);
    }

    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: {
                    permission: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const source = payloadString(event.payload, "source") ?? "customer";
    const title = "Customer support handoff requested";
    const body = "A customer conversation is waiting for an agent.";
    const actionUrl = "/staff/chat/conversations/" + conversation.id;
    return staff.filter((account) => account.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "chat.read"),
    )).map((account) => ({
      recipientType: "STAFF" as const,
      customerUserId: null,
      staffAccountId: account.id,
      recipientEmail: account.email,
      category: policy.category,
      title,
      body,
      actionUrl,
      metadata: { conversationId: conversation.id, source },
      templateKey: "staff.chat-handoff-requested",
      templateData: { title, body, actionUrl },
    }));
  }

  if (event.eventType === "chat.waiting_customer_update") {
    const conversationId = payloadString(event.payload, "conversationId") ?? event.aggregateId;
    const conversation = await tx.chatConversation.findUnique({
      where: { id: conversationId },
      select: {
        id: true,
        status: true,
        assignedAgentId: true,
        customer: { select: { id: true, email: true } },
      },
    });
    if (!conversation) throw new Error("Chat conversation not found for waiting update: " + conversationId);
    // The customer may have been assigned while this event was waiting in the outbox.
    if (conversation.status !== "WAITING_FOR_AGENT" || conversation.assignedAgentId !== null || !conversation.customer) return [];
    const thresholdMinutes = payloadNumber(event.payload, "thresholdMinutes") ?? 0;
    const isLongWait = thresholdMinutes >= 10;
    const title = isLongWait ? "We're sorry you're still waiting" : "We're still connecting you";
    const body = isLongWait
      ? "Your request is still in the customer-care queue. We're sorry for the delay; our team has been alerted."
      : "Your request is still in the customer-care queue. An agent will join as soon as one is available.";
    return [{
      recipientType: "CUSTOMER", customerUserId: conversation.customer.id, staffAccountId: null,
      recipientEmail: conversation.customer.email, category: policy.category, title, body,
      actionUrl: "/account",
      metadata: { conversationId, thresholdMinutes },
      templateKey: "customer.chat-waiting-update",
      templateData: { title, body, actionUrl: "/account", thresholdMinutes },
    }];
  }

  if (event.eventType === "chat.waiting_staff_escalation") {
    const conversationId = payloadString(event.payload, "conversationId") ?? event.aggregateId;
    const conversation = await tx.chatConversation.findUnique({
      where: { id: conversationId },
      select: { id: true, status: true, assignedAgentId: true },
    });
    if (!conversation) throw new Error("Chat conversation not found for waiting escalation: " + conversationId);
    if (conversation.status !== "WAITING_FOR_AGENT" || conversation.assignedAgentId !== null) return [];
    const thresholdMinutes = payloadNumber(event.payload, "thresholdMinutes") ?? 0;
    const staff = await tx.staffAccount.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, email: true,
        roles: {
          select: {
            role: {
              select: {
                permissions: {
                  select: { permission: { select: { name: true } } },
                },
              },
            },
          },
        },
      },
    });
    const title = thresholdMinutes >= 10
      ? "Customer support queue requires urgent attention"
      : "Customer support conversation needs assignment";
    const body = "A customer conversation has been waiting " + thresholdMinutes + " minutes without an agent.";
    const actionUrl = "/inbox";
    return staff.filter((account) => account.roles.some(({ role }) =>
      role.permissions.some(({ permission }) => permission.name === "chat.assign"),
    )).map((account) => ({
      recipientType: "STAFF" as const, customerUserId: null, staffAccountId: account.id,
      recipientEmail: account.email, category: policy.category, title, body, actionUrl,
      metadata: { conversationId: conversation.id, thresholdMinutes },
      templateKey: "staff.chat-waiting-escalation",
      templateData: { title, body, actionUrl, thresholdMinutes },
    }));
  }

  if (event.eventType === "delivery.delivered") {
    const deliveryId = payloadString(event.payload, "deliveryId") ?? event.aggregateId;
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: {
        assignedDeliveryAgent: { select: { id: true, email: true } },
        package: {
          include: {
            fulfillment: {
              include: {
                order: {
                  include: {
                    user: {
                      select: { id: true, email: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!delivery) throw new Error("Delivery not found for notification event: " + deliveryId);
    const order = delivery.package.fulfillment.order;
    const drafts: Draft[] = [];
    const user = order.user;
    const recipientEmail = user?.email ?? order.customerEmail;
    if (recipientEmail) {
      const title = "Your order has been delivered";
      const body = "Your order " + order.orderNumber + " has been delivered successfully.";
      const actionUrl = user ? "/account/orders/" + order.id : "/orders/guest";
      drafts.push({
        recipientType: "CUSTOMER", customerUserId: user?.id ?? null, staffAccountId: null,
        recipientEmail, category: policy.category, title, body, actionUrl,
        metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber },
        templateKey: "customer.delivery-delivered",
        templateData: { title, body, actionUrl, deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber },
      });
    }
    if (delivery.assignedDeliveryAgent) {
      drafts.push({
        recipientType: "DELIVERY_AGENT", customerUserId: null, staffAccountId: null,
        deliveryAgentAccountId: delivery.assignedDeliveryAgent.id,
        recipientEmail: delivery.assignedDeliveryAgent.email, category: policy.category,
        title: "Delivery completed",
        body: "Order " + order.orderNumber + " has been marked as delivered successfully.",
        actionUrl: "/delivery-agent",
        metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber, status: "DELIVERED" },
        templateKey: "delivery-agent.delivery-completed",
        templateData: { orderNumber: order.orderNumber, actionUrl: "/delivery-agent" },
      });
    }
    return drafts;
  }

  if (event.eventType === "delivery.cancelled") {
    const deliveryId = payloadString(event.payload, "deliveryId") ?? event.aggregateId;
    const agentId = payloadString(event.payload, "assignedDeliveryAgentAccountId");
    if (!agentId) return [];
    const [delivery, agent] = await Promise.all([
      tx.delivery.findUnique({
        where: { id: deliveryId },
        include: { package: { include: { fulfillment: { include: { order: { select: { id: true, orderNumber: true } } } } } } },
      }),
      tx.deliveryAgentAccount.findUnique({ where: { id: agentId }, select: { id: true, email: true, status: true } }),
    ]);
    if (!delivery) throw new Error("Delivery not found for cancellation notification: " + deliveryId);
    if (!agent || agent.status !== "ACTIVE") return [];
    const order = delivery.package.fulfillment.order;
    return [{
      recipientType: "DELIVERY_AGENT", customerUserId: null, staffAccountId: null,
      deliveryAgentAccountId: agent.id, recipientEmail: agent.email,
      category: policy.category, title: "Delivery cancelled",
      body: "The delivery for order " + order.orderNumber + " has been cancelled.",
      actionUrl: "/delivery-agent",
      metadata: { deliveryId: delivery.id, orderId: order.id, orderNumber: order.orderNumber, status: "CANCELLED" },
      templateKey: "delivery-agent.delivery-cancelled",
      templateData: { orderNumber: order.orderNumber, actionUrl: "/delivery-agent" },
    }];
  }

  throw new Error("Unsupported notification event type: " + event.eventType);
}

function identity(draft: Draft): string {
  if (draft.customerUserId) return "CUSTOMER:" + draft.customerUserId;
  if (draft.staffAccountId) return "STAFF:" + draft.staffAccountId;
  if (draft.deliveryAgentAccountId) return "DELIVERY_AGENT:" + draft.deliveryAgentAccountId;
  return "GUEST:" + draft.recipientEmail;
}

async function fanOut(event: OutboxEvent, workerId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM notification_outbox
      WHERE id = ${event.id}::uuid AND status = 'PROCESSING' AND "lockedBy" = ${workerId}
      FOR UPDATE
    `;
    if (locked.length !== 1) throw new Error("Notification outbox lease was lost");

    const policy = getNotificationEventPolicy(event.eventType);
    const drafts = await resolveDrafts(tx, event);
    if (drafts.length) {
      const customerIds = drafts.flatMap((draft) => draft.customerUserId ? [draft.customerUserId] : []);
      const staffIds = drafts.flatMap((draft) => draft.staffAccountId ? [draft.staffAccountId] : []);
      const preferenceOr: Prisma.NotificationPreferenceWhereInput[] = [];
      if (customerIds.length) preferenceOr.push({ recipientType: "CUSTOMER", customerUserId: { in: customerIds }, category: policy.category });
      if (staffIds.length) preferenceOr.push({ recipientType: "STAFF", staffAccountId: { in: staffIds }, category: policy.category });
      const preferences = preferenceOr.length
        ? await tx.notificationPreference.findMany({ where: { OR: preferenceOr } })
        : [];
      const preferenceMap = new Map(preferences.map((preference) => [
        preference.recipientType === "CUSTOMER"
          ? "CUSTOMER:" + preference.customerUserId
          : preference.recipientType === "STAFF"
            ? "STAFF:" + preference.staffAccountId
            : "STAFF:" + preference.staffAccountId,
        preference,
      ]));
      const inAppDrafts = drafts.filter((draft) => {
        if (!draft.customerUserId && !draft.staffAccountId && !draft.deliveryAgentAccountId) return false;
        const preference = preferenceMap.get(identity(draft));
        return policy.inAppMandatory || preference?.inAppEnabled !== false;
      });
      const notificationByIdentity = new Map<string, { id: string }>();

      if (inAppDrafts.length) {
        await tx.notification.createMany({
          data: inAppDrafts.map((draft) => ({
            outboxEventId: event.id, recipientType: draft.recipientType,
            customerUserId: draft.customerUserId, staffAccountId: draft.staffAccountId,
            deliveryAgentAccountId: draft.deliveryAgentAccountId ?? null,
            category: draft.category, title: draft.title, body: draft.body,
            actionUrl: draft.actionUrl, metadata: draft.metadata,
          })),
          skipDuplicates: true,
        });

        const inAppCustomerIds = inAppDrafts.flatMap((draft) => draft.customerUserId ? [draft.customerUserId] : []);
        const inAppStaffIds = inAppDrafts.flatMap((draft) => draft.staffAccountId ? [draft.staffAccountId] : []);
        const inAppAgentIds = inAppDrafts.flatMap((draft) => draft.deliveryAgentAccountId ? [draft.deliveryAgentAccountId] : []);
        const notificationRows = await tx.notification.findMany({
          where: {
            outboxEventId: event.id,
            OR: [
              ...(inAppCustomerIds.length ? [{ recipientType: "CUSTOMER" as const, customerUserId: { in: inAppCustomerIds } }] : []),
              ...(inAppStaffIds.length ? [{ recipientType: "STAFF" as const, staffAccountId: { in: inAppStaffIds } }] : []),
              ...(inAppAgentIds.length ? [{ recipientType: "DELIVERY_AGENT" as const, deliveryAgentAccountId: { in: inAppAgentIds } }] : []),
            ],
          },
          select: { id: true, customerUserId: true, staffAccountId: true, deliveryAgentAccountId: true },
        });
        for (const notification of notificationRows) {
          const key = notification.customerUserId
            ? "CUSTOMER:" + notification.customerUserId
            : notification.staffAccountId
              ? "STAFF:" + notification.staffAccountId
              : "DELIVERY_AGENT:" + notification.deliveryAgentAccountId;
          notificationByIdentity.set(key, { id: notification.id });
        }
      }

      // Email policy is decided by the event, not by a recipient's broad
      // category preference. Routine events cannot be promoted to email.
      const emailDrafts = drafts.filter((draft) => {
        if (policy.emailMode === "MANDATORY") return true;
        if (policy.emailMode === "GUEST_TRANSACTIONAL") {
          return draft.recipientType === "CUSTOMER" && draft.customerUserId === null;
        }
        return false;
      });
      if (emailDrafts.length) {
        await tx.notificationEmailDelivery.createMany({
          data: emailDrafts.map((draft) => ({
            notificationId: notificationByIdentity.get(identity(draft))?.id ?? null,
            eventRecipientKey: "v1:" + event.id + ":" + identity(draft),
            recipientEmail: draft.recipientEmail,
            templateKey: draft.templateKey,
            templateData: draft.templateData,
          })),
          skipDuplicates: true,
        });
      }
    }

    const completed = await tx.notificationOutbox.updateMany({
      where: { id: event.id, status: "PROCESSING", lockedBy: workerId },
      data: { status: "PROCESSED", processedAt: new Date(), lockedAt: null, lockedBy: null, lastError: null },
    });
    if (completed.count !== 1) throw new Error("Notification outbox lease was lost before completion");
  });
}

async function recordFailure(event: OutboxEvent, workerId: string, error: unknown): Promise<void> {
  const terminal = event.attemptCount >= MAX_ATTEMPTS;
  const delay = Math.min(30_000 * 2 ** Math.max(0, event.attemptCount - 1), MAX_BACKOFF_MS);
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 2000);
  await prisma.notificationOutbox.updateMany({
    where: { id: event.id, status: "PROCESSING", lockedBy: workerId },
    data: {
      status: terminal ? "DEAD" : "PENDING",
      availableAt: new Date(Date.now() + delay),
      lockedAt: null, lockedBy: null, lastError: message,
    },
  });
}

export async function processNotificationOutboxBatch(options: { eventId?: string } = {}): Promise<{ claimed: number; processed: number; failed: number }> {
  const workerId = randomUUID();
  const eventFilter = options.eventId
    ? Prisma.sql`AND id = ${options.eventId}::uuid`
    : Prisma.empty;
  const events = await prisma.$queryRaw<OutboxEvent[]>`
    WITH candidates AS (
      SELECT id FROM notification_outbox
      WHERE (
        (status = 'PENDING' AND "availableAt" <= NOW())
        OR (status = 'PROCESSING' AND "lockedAt" <= NOW() - (${LEASE_MS} * INTERVAL '1 millisecond'))
      )
      ${eventFilter}
      ORDER BY "availableAt" ASC, "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT ${BATCH_SIZE}
    )
    UPDATE notification_outbox AS outbox
    SET status = 'PROCESSING',
        "attemptCount" = outbox."attemptCount" + 1,
        "lockedAt" = NOW(), "lockedBy" = ${workerId}, "updatedAt" = NOW()
    FROM candidates
    WHERE outbox.id = candidates.id
    RETURNING outbox.id, outbox."eventType", outbox."aggregateId", outbox.payload, outbox."attemptCount"
  `;

  let processed = 0;
  let failed = 0;
  for (const event of events) {
    try {
      await fanOut(event, workerId);
      processed += 1;
    } catch (error) {
      failed += 1;
      try {
        await recordFailure(event, workerId, error);
      } catch (recordError) {
        logger.error("Failed to record notification outbox event failure", undefined, { eventId: event.id, errorName: recordError instanceof Error ? recordError.name : "UnknownError" });
      }
      logger.error("Notification outbox event processing failed", undefined, { eventId: event.id, eventType: event.eventType, errorName: error instanceof Error ? error.name : "UnknownError" });
    }
  }
  return { claimed: events.length, processed, failed };
}
