"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Package, Truck, CreditCard, MapPin, RefreshCw, ExternalLink, Clock3, CheckCircle2, Headphones } from "lucide-react";
import { apiRequest, restoreAuthSession } from "@/lib/api/client";
import DriverLiveMap from "@/components/DriverLiveMap";

type OrderItem = {
  id: string;
  productName: string;
  variantName: string | null;
  sku: string;
  quantity: number;
  unitPrice: number | string;
  totalPrice: number | string;
};
type OrderPayment = {
  id: string;
  provider: string;
  status: string;
  amount: number | string;
  currency: string;
  paidAt: string | null;
  createdAt: string;
};
type OrderRecord = {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: number | string;
  discountAmount: number | string;
  deliveryFee: number | string;
  deliveryZoneName: string | null;
  totalAmount: number | string;
  currency: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  payments: OrderPayment[];
  fulfillment: null | {
    status: string;
    startedAt: string | null;
    completedAt: string | null;
    packages: Array<{
      id: string;
      trackingNumber: string | null;
      status: string;
      delivery: null | { status: string; shippedAt: string | null; deliveredAt: string | null };
    }>;
  };
};
type TrackingEvent = {
  source: string;
  rawStatus: string;
  normalizedStatus: string | null;
  occurredAt: string;
  location: unknown;
};
type DeliveryAttempt = {
  status: string;
  attemptedAt: string;
  notes: string | null;
  location: unknown;
};
type DeliveryTracking = {
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string;
  payments: Array<{
    id: string; provider: string; status: string; amount: number | string; currency: string;
    createdAt: string; paidAt: string | null; failedAt: string | null;
    reconciliationAt: string | null; reconciledAt: string | null; reconciliationRequired: boolean;
  }>;
  returnRequests: Array<{ id: string; status: string; requestedAt: string; reviewedAt: string | null; updatedAt: string }>;
  refunds: Array<{
    id: string; reference: string; status: string; amount: number | string; currency: string;
    createdAt: string; processedAt: string | null;
  }>;
  fulfillment: null | {
    status: string;
    packages: Array<{
      id: string;
      trackingNumber: string | null;
      trackingNumberSource: string;
      status: string;
      createdAt: string;
      delivery: null | {
        provider: string | null;
        externalReference: string | null;
        externalReferenceSource: string;
        status: string;
        shippedAt: string | null;
        deliveredAt: string | null;
        shipments: Array<{
          id: string;
          providerCode: string;
          providerShipmentReference: string | null;
          trackingNumber: string | null;
          trackingNumberSource: string;
          trackingUrl: string | null;
          status: string;
          lastKnownRawStatus: string | null;
          createdAt: string;
          updatedAt: string;
        }>;
        trackingEvents: Array<TrackingEvent & { id: string }>;
        attempts: DeliveryAttempt[];
      };
    }>;
  };
};
type OrdersResponse = { orders: OrderRecord[] };
type TrackingResponse = { tracking: DeliveryTracking };

const money = (value: number | string, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(Number(value));
const dateTime = (value: string) =>
  new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const readable = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

function safeTrackingUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function locationText(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const location = value as Record<string, unknown>;
  const parts = [location.name, location.address, location.city, location.state]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0);
  const latitude = typeof location.latitude === "number" ? location.latitude : Number(location.latitude);
  const longitude = typeof location.longitude === "number" ? location.longitude : Number(location.longitude);
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    const accuracy = typeof location.accuracyM === "number" && Number.isFinite(location.accuracyM)
      ? ` (±${Math.round(location.accuracyM)} m accuracy)`
      : "";
    parts.push(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}${accuracy}`);
  }
  return parts.length ? parts.join(", ") : null;
}

export default function CustomerOrderDetailsPage() {
  const params = useParams<{ orderId: string }>();
  const router = useRouter();
  const orderId = params.orderId;
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [tracking, setTracking] = useState<DeliveryTracking | null>(null);
  const [trackingError, setTrackingError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadOrder() {
    setLoading(true);
    setError("");
    setTracking(null);
    setTrackingError("");
    try {
      if (!(await restoreAuthSession())) {
        router.replace("/login?redirect=" + encodeURIComponent("/account/orders/" + orderId));
        return;
      }
      const response = await apiRequest<OrdersResponse>("/orders?page=1&limit=50", { authenticated: true });
      const match = response.orders?.find((candidate) => candidate.id === orderId);
      if (!match) {
        setError("We couldn't find this order in your account. Check that you're signed in with the account used at checkout.");
        return;
      }
      setOrder(match);
      try {
        const trackingResponse = await apiRequest<TrackingResponse>(
          `/deliveries/orders/${encodeURIComponent(orderId)}/tracking`,
          { authenticated: true },
        );
        setTracking(trackingResponse.tracking);
      } catch (cause) {
        setTrackingError("Live courier updates are temporarily unavailable. Please try again later.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't load this order. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOrder();
    // The order ID is the only value that should trigger a new lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  useEffect(() => {
    if (!order?.id) return;
    let active = true;
    const refreshTracking = async () => {
      try {
        const response = await apiRequest<TrackingResponse>(
          `/deliveries/orders/${encodeURIComponent(order.id)}/tracking`,
          { authenticated: true },
        );
        if (active) {
          setTracking(response.tracking);
          setTrackingError("");
        }
      } catch {
        // Keep the last successful location visible if a background refresh fails.
      }
    };
    const interval = window.setInterval(() => { void refreshTracking(); }, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [order?.id]);

  const statusColor = order?.status === "CONFIRMED" || order?.status === "COMPLETED"
    ? "#087f5b"
    : order?.status === "CANCELLED" ? "#b42318" : "#9a5b08";

    const orderMilestones: Array<{ key: string; label: string; at: string; detail: string; kind: string }> = order ? [
    { key: "order-created", label: "Order placed", at: order.createdAt, detail: order.orderNumber, kind: "order" },
    ...(tracking?.payments ?? order.payments.map((payment) => ({
      ...payment, failedAt: null, reconciliationAt: null, reconciledAt: null, reconciliationRequired: false,
    }))).flatMap((payment) => [
      ...(payment.status === "SUCCESS" && payment.paidAt ? [{
        key: "payment-success-" + payment.id, label: "Payment confirmed", at: payment.paidAt,
        detail: payment.provider + " · " + money(payment.amount, payment.currency), kind: "payment",
      }] : []),
      ...(payment.status !== "SUCCESS" && payment.failedAt ? [{
        key: "payment-failed-" + payment.id, label: "Payment attempt failed", at: payment.failedAt,
        detail: payment.provider + " · " + readable(payment.status), kind: "payment",
      }] : []),
      ...(payment.reconciliationAt ? [{
        key: "payment-reconciliation-" + payment.id, label: "Payment reconciliation required", at: payment.reconciliationAt,
        detail: "We are verifying this payment.", kind: "payment",
      }] : []),
      ...(payment.reconciledAt ? [{
        key: "payment-reconciled-" + payment.id, label: "Payment reconciliation completed", at: payment.reconciledAt,
        detail: "Payment verification was completed.", kind: "payment",
      }] : []),
    ]),
    ...(order.fulfillment?.startedAt ? [{
      key: "fulfillment-started", label: "Fulfilment started", at: order.fulfillment.startedAt,
      detail: "Your order entered warehouse processing.", kind: "fulfillment",
    }] : []),
    ...(tracking?.fulfillment?.packages ?? []).flatMap((pkg) => [
      {
        key: "package-created-" + pkg.id, label: "Package prepared", at: pkg.createdAt,
        detail: pkg.trackingNumber ? "Tracking number: " + pkg.trackingNumber : "A package was created for your order.", kind: "package",
      },
      ...(pkg.delivery?.shippedAt ? [{
        key: "delivery-shipped-" + pkg.id, label: "Package dispatched", at: pkg.delivery.shippedAt,
        detail: pkg.trackingNumber ? "Tracking number: " + pkg.trackingNumber : "Your package has left the warehouse.", kind: "delivery",
      }] : []),
      ...(pkg.delivery?.trackingEvents ?? [])
        // The canonical deliveredAt milestone below represents the final delivery;
        // suppress a matching courier event so the customer does not see it twice.
        .filter((event) => event.rawStatus !== "LOCATION_UPDATE" && !(event.normalizedStatus === "DELIVERED" && pkg.delivery?.deliveredAt))
        .map((event) => ({
        key: "tracking-event-" + event.id,
        label: readable(event.normalizedStatus ?? event.rawStatus),
        at: event.occurredAt,
        detail: [event.source === "COURIER_API" ? "Courier update" : readable(event.source), locationText(event.location)].filter(Boolean).join(" · "),
        kind: "delivery",
      })),
      ...(pkg.delivery?.attempts ?? []).map((attempt, index) => ({
        key: "delivery-attempt-" + pkg.id + "-" + index + "-" + attempt.attemptedAt,
        label: "Delivery attempt: " + readable(attempt.status),
        at: attempt.attemptedAt,
        detail: locationText(attempt.location) ?? "A delivery attempt was recorded.",
        kind: "delivery",
      })),
      ...(pkg.delivery?.deliveredAt ? [{
        key: "delivery-delivered-" + pkg.id, label: "Package delivered", at: pkg.delivery.deliveredAt,
        detail: "This package was marked as delivered.", kind: "delivery",
      }] : []),
    ]),
    ...(order.fulfillment?.completedAt ? [{
      key: "fulfillment-completed", label: "Fulfilment completed", at: order.fulfillment.completedAt,
      detail: "All order quantities were marked as fulfilled.", kind: "fulfillment",
    }] : []),
    ...(tracking?.returnRequests ?? []).flatMap((returnRequest) => [
      {
        key: "return-requested-" + returnRequest.id, label: "Return requested", at: returnRequest.requestedAt,
        detail: "A return request was submitted.", kind: "return",
      },
      ...(returnRequest.reviewedAt ? [{
        key: "return-reviewed-" + returnRequest.id, label: "Return reviewed", at: returnRequest.reviewedAt,
        detail: "Return status: " + readable(returnRequest.status), kind: "return",
      }] : []),
    ]),
    ...(tracking?.refunds ?? []).flatMap((refund) => [
      {
        key: "refund-created-" + refund.id, label: "Refund initiated", at: refund.createdAt,
        detail: money(refund.amount, refund.currency) + " · " + readable(refund.status), kind: "refund",
      },
      ...(refund.processedAt ? [{
        key: "refund-processed-" + refund.id,
        label: refund.status === "SUCCESS" ? "Refund completed" : "Refund processing update",
        at: refund.processedAt,
        detail: money(refund.amount, refund.currency) + " · " + readable(refund.status), kind: "refund",
      }] : []),
    ]),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()) : [];

  return (
    <main style={{ minHeight: "55vh", background: "#f8f9fb", padding: "40px 20px 64px" }}>
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <Link href="/account?section=orders" style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#17365d", textDecoration: "none", marginBottom: 24, fontWeight: 600 }}>
          <ArrowLeft size={17} /> Back to my orders
        </Link>

        {loading ? (
          <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 32 }}>
            <p style={{ margin: 0, color: "#667085" }}>Loading your order details…</p>
          </section>
        ) : error ? (
          <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 32 }}>
            <h1 style={{ color: "#142b49", fontSize: 24, marginTop: 0 }}>Order details unavailable</h1>
            <p style={{ color: "#667085", lineHeight: 1.6 }}>{error}</p>
            <button type="button" onClick={() => void loadOrder()} style={{ display: "inline-flex", alignItems: "center", gap: 8, border: 0, borderRadius: 8, padding: "11px 16px", background: "#f07824", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
              <RefreshCw size={16} /> Try again
            </button>
          </section>
        ) : order ? (
          <>
            <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 28, marginBottom: 18 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
                <div>
                  <p style={{ color: "#a65b1b", fontSize: 12, fontWeight: 800, letterSpacing: ".08em", margin: "0 0 8px" }}>ORDER DETAILS</p>
                  <h1 style={{ color: "#142b49", fontSize: 26, margin: "0 0 8px", overflowWrap: "anywhere" }}>{order.orderNumber}</h1>
                  <p style={{ color: "#667085", margin: 0 }}>Placed {dateTime(order.createdAt)}</p>
                </div>
                <span style={{ color: statusColor, background: statusColor + "12", borderRadius: 999, padding: "8px 13px", fontSize: 13, fontWeight: 800 }}>{readable(order.status)}</span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 20, marginTop: 24, paddingTop: 20, borderTop: "1px solid #edf0f4" }}>
                <div style={{ minWidth: 180 }}><span style={{ color: "#667085", fontSize: 13 }}>Order total</span><strong style={{ display: "block", color: "#142b49", fontSize: 22, marginTop: 4 }}>{money(order.totalAmount, order.currency)}</strong></div>
                <div style={{ minWidth: 180 }}><span style={{ color: "#667085", fontSize: 13 }}>Delivery zone</span><strong style={{ display: "block", color: "#142b49", marginTop: 7 }}>{order.deliveryZoneName ?? "Standard delivery"}</strong></div>
              </div>
            </section>

            <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 24, marginBottom: 18 }}>
              <h2 style={{ display: "flex", alignItems: "center", gap: 10, color: "#142b49", fontSize: 18, margin: "0 0 18px" }}><Package size={19} /> Items ordered</h2>
              <div style={{ display: "grid", gap: 14 }}>
                {order.items.map((item) => (
                  <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "1px solid #edf0f4", paddingBottom: 14 }}>
                    <div><strong style={{ color: "#142b49" }}>{item.productName}</strong><p style={{ color: "#667085", fontSize: 13, margin: "5px 0 0" }}>{item.variantName ?? "Standard variant"} · SKU {item.sku} · Qty {item.quantity}</p></div>
                    <strong style={{ color: "#142b49", whiteSpace: "nowrap" }}>{money(item.totalPrice, order.currency)}</strong>
                  </div>
                ))}
              </div>
              <div style={{ maxWidth: 340, marginLeft: "auto", display: "grid", gap: 9, paddingTop: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#667085" }}><span>Subtotal</span><span>{money(order.subtotal, order.currency)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#667085" }}><span>Discount</span><span>−{money(order.discountAmount, order.currency)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#667085" }}><span>Delivery</span><span>{money(order.deliveryFee, order.currency)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#142b49", fontWeight: 800, borderTop: "1px solid #edf0f4", paddingTop: 12 }}><span>Total</span><span>{money(order.totalAmount, order.currency)}</span></div>
              </div>
            </section>

            <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 24, marginBottom: 18 }}>
              <h2 style={{ display: "flex", alignItems: "center", gap: 10, color: "#142b49", fontSize: 18, margin: "0 0 16px" }}><CreditCard size={19} /> Payment history</h2>
              {order.payments.length ? order.payments.map((payment) => (
                <div key={payment.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, padding: "12px 0", borderBottom: "1px solid #edf0f4" }}>
                  <div><strong style={{ color: "#142b49" }}>{payment.provider}</strong><p style={{ color: "#667085", fontSize: 13, margin: "4px 0 0" }}>{payment.paidAt ? "Paid " + dateTime(payment.paidAt) : "Created " + dateTime(payment.createdAt)}</p></div>
                  <div style={{ textAlign: "right" }}><strong style={{ color: "#142b49" }}>{money(payment.amount, payment.currency)}</strong><p style={{ color: payment.status === "SUCCESS" ? "#087f5b" : "#667085", fontSize: 12, fontWeight: 700, margin: "4px 0 0" }}>{readable(payment.status)}</p></div>
                </div>
              )) : <p style={{ color: "#667085" }}>No payment attempts are recorded for this order.</p>}
            </section>

            <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 24, marginBottom: 18 }}>
              <h2 style={{ display: "flex", alignItems: "center", gap: 10, color: "#142b49", fontSize: 18, margin: "0 0 18px" }}><Clock3 size={19} /> Order journey</h2>
              {orderMilestones.length ? (
                <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 16 }}>
                  {orderMilestones.map((milestone, index) => (
                    <li key={milestone.key} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                      <span style={{ width: 26, height: 26, flex: "0 0 26px", borderRadius: "50%", display: "grid", placeItems: "center", background: index === orderMilestones.length - 1 ? "#e8f5ef" : "#f1f4f8", color: index === orderMilestones.length - 1 ? "#087f5b" : "#667085" }}>
                        {milestone.kind === "payment" ? <CreditCard size={14} /> : milestone.kind === "package" ? <Package size={14} /> : <CheckCircle2 size={14} />}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", color: "#344054", fontSize: 14 }}>{milestone.label}</strong>
                        <span style={{ display: "block", color: "#667085", fontSize: 12, marginTop: 3 }}>{dateTime(milestone.at)}</span>
                        <span style={{ display: "block", color: "#667085", fontSize: 12, marginTop: 3 }}>{milestone.detail}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : <p style={{ color: "#667085", margin: 0 }}>Order progress will appear here as updates are recorded.</p>}
              <p style={{ color: "#98a2b3", fontSize: 12, margin: "16px 0 0" }}>Warehouse picking and packing timestamps are not yet recorded separately, so they are not shown as completed milestones.</p>
            </section>

            <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 24 }}>
              <h2 style={{ display: "flex", alignItems: "center", gap: 10, color: "#142b49", fontSize: 18, margin: "0 0 14px" }}><Truck size={19} /> Fulfilment and delivery</h2>
              {order.fulfillment ? <div style={{ color: "#475467" }}>
                <p style={{ marginTop: 0 }}>Fulfilment status: <strong>{readable(order.fulfillment.status)}</strong></p>
                {order.fulfillment.packages.length ? order.fulfillment.packages.map((pkg) => {
                  const livePackage = tracking?.fulfillment?.packages.find((candidate) => candidate.id === pkg.id);
                  const delivery = livePackage?.delivery;
                  const timeline = [
                    ...(delivery?.shippedAt ? [{ key: "shipped", label: "Handed to delivery", at: delivery.shippedAt, detail: null as string | null }] : []),
                    ...(delivery?.trackingEvents ?? []).filter((event) => event.rawStatus !== "LOCATION_UPDATE").map((event, index) => ({
                      key: "event-" + index,
                      label: readable(event.normalizedStatus ?? event.rawStatus),
                      at: event.occurredAt,
                      detail: locationText(event.location) ?? ("Update source: " + readable(event.source)),
                    })),
                    ...(delivery?.attempts ?? []).map((attempt, index) => ({
                      key: "attempt-" + index,
                      label: "Delivery attempt · " + readable(attempt.status),
                      at: attempt.attemptedAt,
                      detail: attempt.notes ?? locationText(attempt.location),
                    })),
                    ...(delivery?.deliveredAt && !(delivery.trackingEvents ?? []).some((event) => event.normalizedStatus === "DELIVERED") ? [{ key: "delivered", label: "Delivered", at: delivery.deliveredAt, detail: null as string | null }] : []),
                  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
                  const latestGps = delivery?.trackingEvents
                    .filter((event) => event.rawStatus === "LOCATION_UPDATE" && locationText(event.location))
                    .sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime())[0];
                  const gpsLocation = latestGps?.location && typeof latestGps.location === "object"
                    ? latestGps.location as Record<string, unknown>
                    : null;
                  const latitude = typeof gpsLocation?.latitude === "number" ? gpsLocation.latitude : Number(gpsLocation?.latitude);
                  const longitude = typeof gpsLocation?.longitude === "number" ? gpsLocation.longitude : Number(gpsLocation?.longitude);
                  const hasGpsCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);
                  const shipment = delivery?.shipments.find((candidate) => candidate.trackingUrl) ?? delivery?.shipments[0];
                  const trackingUrl = safeTrackingUrl(shipment?.trackingUrl ?? null);
                  const trackingNumber = shipment?.trackingNumber ?? pkg.trackingNumber;
                  return (
                    <div key={pkg.id} style={{ background: "#f8f9fb", borderRadius: 12, padding: 16, marginTop: 12 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                        <div><strong style={{ color: "#142b49" }}>Package {trackingNumber ? "· " + trackingNumber : ""}</strong><p style={{ margin: "5px 0 0", fontSize: 13, color: "#667085" }}>Package: {readable(livePackage?.status ?? pkg.status)}{delivery ? " · Delivery: " + readable(delivery.status) : ""}</p></div>
                        {trackingUrl ? <a href={trackingUrl} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#17365d", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>Courier tracking <ExternalLink size={14} /></a> : null}
                      </div>
                      {latestGps && hasGpsCoordinates ? <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 14, padding: 13, background: "#eef8f2", border: "1px solid #d7eee0", borderRadius: 10 }}>
                        <div>
                          <strong style={{ display: "block", color: "#176b45", fontSize: 13 }}>Latest driver location</strong>
                          <span style={{ display: "block", color: "#475467", fontSize: 12, marginTop: 4 }}>{latitude.toFixed(5)}, {longitude.toFixed(5)}{typeof gpsLocation?.accuracyM === "number" ? ` · ±${Math.round(gpsLocation.accuracyM)} m accuracy` : ""}</span>
                          <span style={{ display: "block", color: "#667085", fontSize: 11, marginTop: 3 }}>Updated {dateTime(latestGps.occurredAt)}</span>
                        </div>
                        <a href={`https://www.google.com/maps?q=${latitude},${longitude}`} target="_blank" rel="noopener noreferrer" style={{ color: "#176b45", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>View map <ExternalLink size={13} /></a>
                      </div> : null}
                      {latestGps && hasGpsCoordinates ? <DriverLiveMap latitude={latitude} longitude={longitude} occurredAt={latestGps.occurredAt} accuracyM={typeof gpsLocation?.accuracyM === "number" ? gpsLocation.accuracyM : undefined} /> : null}
                      {delivery?.provider || shipment?.providerCode ? <p style={{ color: "#667085", fontSize: 13, margin: "10px 0 0" }}>Courier: {delivery?.provider ?? shipment?.providerCode}</p> : null}
                      {delivery?.externalReference ? <p style={{ color: "#667085", fontSize: 13, margin: "5px 0 0" }}>Shipment reference: {delivery.externalReference} · {delivery.externalReferenceSource === "COURIER" ? "Courier supplied" : "Manually recorded"}</p> : null}
                      {trackingNumber ? <p style={{ color: "#667085", fontSize: 12, margin: "5px 0 0" }}>Tracking number source: {(shipment?.trackingNumberSource ?? livePackage?.trackingNumberSource ?? "MANUAL") === "COURIER" ? "Courier supplied" : "Manually recorded"}</p> : null}
                      {timeline.length ? <div style={{ display: "grid", gap: 12, marginTop: 16, paddingTop: 14, borderTop: "1px solid #e7eaf0" }}>
                        {timeline.map((event, index) => <div key={event.key} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                          <span style={{ color: index === 0 ? "#087f5b" : "#98a2b3", marginTop: 2 }}>{event.label === "Delivered" ? <CheckCircle2 size={16} /> : <Clock3 size={16} />}</span>
                          <div><strong style={{ color: "#344054", fontSize: 13 }}>{event.label}</strong><p style={{ color: "#667085", fontSize: 12, margin: "3px 0 0" }}>{dateTime(event.at)}{event.detail ? " · " + event.detail : ""}</p></div>
                        </div>)}
                      </div> : <p style={{ color: "#667085", fontSize: 13, margin: "12px 0 0" }}>No courier tracking events have been received for this package yet.</p>}
                    </div>
                  );
                }) : <p>No packages have been assigned yet.</p>}
              </div> : <p style={{ color: "#667085", margin: 0 }}>Your order is awaiting fulfilment. Delivery updates will appear here when available.</p>}
              {trackingError ? <p role="status" style={{ color: "#8a5a13", fontSize: 13, margin: "14px 0 0" }}>Live courier updates are unavailable right now. The order and package information above may still be available. {trackingError}</p> : null}
              <Link href={"/track-order?order=" + encodeURIComponent(order.orderNumber)} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 16, color: "#17365d", fontWeight: 700, textDecoration: "none" }}><MapPin size={16} /> Track this order</Link>
              <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("ccb:open-support-chat", { detail: { orderId: order.id } }))} style={{ display: "inline-flex", alignItems: "center", gap: 8, margin: "16px 0 0 18px", border: 0, background: "transparent", color: "#f07824", fontWeight: 700, cursor: "pointer" }}><Headphones size={16} /> Get help with this order</button>
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
