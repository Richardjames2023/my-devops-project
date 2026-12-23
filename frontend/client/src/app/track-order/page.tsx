"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock3, Headphones, Package, RefreshCw, Truck } from "lucide-react";
import { apiRequest, restoreAuthSession } from "@/lib/api/client";
import DriverLiveMap from "@/components/DriverLiveMap";

type OrderSummary = { id: string; orderNumber: string };
type OrdersResponse = { orders: OrderSummary[] };
type GuestOrder = {
  id: string; orderNumber: string; status: string; totalAmount: string | number;
  currency: string; createdAt: string;
  items?: Array<{ id: string; productName: string; quantity: number; totalPrice: string | number }>;
};
type Tracking = {
  id: string; orderNumber: string; status: string; createdAt: string;
  payments: Array<{ id: string; provider: string; status: string; amount: string | number; currency: string; createdAt: string; paidAt: string | null; failedAt: string | null; reconciliationAt: string | null; reconciledAt: string | null; reconciliationRequired: boolean }>;
  returnRequests: Array<{ id: string; status: string; requestedAt: string; reviewedAt: string | null; updatedAt: string }>;
  refunds: Array<{ id: string; status: string; amount: string | number; currency: string; createdAt: string; processedAt: string | null }>;
  fulfillment: null | { status: string; packages: Array<{ id: string; trackingNumber: string | null; status: string; createdAt: string; delivery: null | { status: string; shippedAt: string | null; deliveredAt: string | null; trackingEvents: Array<{ id: string; source: string; rawStatus: string; normalizedStatus: string | null; occurredAt: string; location: unknown }>; attempts: Array<{ status: string; attemptedAt: string; notes: string | null }> } }> };
};
type TimelineItem = { id: string; label: string; at: string; detail: string };

const money = (value: string | number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(Number(value));
const dateTime = (value: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const readable = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\\b\\w/g, (letter) => letter.toUpperCase());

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

function guestCredential(orderNumber: string) {
  const raw = window.sessionStorage.getItem("ccb_checkout_confirmation");
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { orderNumber?: string; orderId?: string; isGuest?: boolean; guestAccessToken?: string };
    if (saved.isGuest && saved.orderNumber === orderNumber && saved.orderId && saved.guestAccessToken) return saved;
  } catch { window.sessionStorage.removeItem("ccb_checkout_confirmation"); }
  return null;
}

export default function TrackOrderPage() {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [guestOrder, setGuestOrder] = useState<GuestOrder | null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setOrderNumber(new URLSearchParams(window.location.search).get("order")?.trim() ?? "");
  }, []);

  const findOrder = useCallback(async () => {
    if (orderNumber === null) return;
    if (!orderNumber) { setError("Enter the order number from your confirmation."); setLoading(false); return; }
    setLoading(true); setError(""); setGuestOrder(null); setTracking(null);
    try {
      const guest = guestCredential(orderNumber);
      if (guest) {
        if (!guest.orderId || !guest.guestAccessToken) {
          throw new Error("The saved guest tracking details are incomplete. Please use the tracking link from your order confirmation.");
        }
        const headers = { "x-guest-order-token": guest.guestAccessToken };
        const [orderResponse, trackingResponse] = await Promise.all([
          apiRequest<{ order: GuestOrder }>(`/orders/guest/${encodeURIComponent(guest.orderId)}`, { headers, credentials: "include" }),
          apiRequest<{ tracking: Tracking }>(`/deliveries/guest/orders/${encodeURIComponent(guest.orderId)}/tracking`, { headers, credentials: "include" }),
        ]);
        if (orderResponse.order.orderNumber !== orderNumber || trackingResponse.tracking.id !== guest.orderId) throw new Error("The guest order details could not be verified.");
        setGuestOrder(orderResponse.order); setTracking(trackingResponse.tracking); return;
      }

      const authenticated = await restoreAuthSession();
      if (!authenticated) {
        setError("We couldn't find a saved guest tracking session for this order. If you placed the order on this device, use the same browser tab. Otherwise, sign in to the account used at checkout.");
        return;
      }
      const response = await apiRequest<OrdersResponse>("/orders?page=1&limit=50", { authenticated: true });
      const order = response.orders?.find((item) => item.orderNumber === orderNumber);
      if (!order) { setError("We couldn't find this order in the signed-in account. Please sign in with the account used to place the order."); return; }
      router.replace("/account/orders/" + encodeURIComponent(order.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't retrieve this order. Please try again.");
    } finally { setLoading(false); }
  }, [orderNumber, router]);

  useEffect(() => { if (orderNumber !== null) void findOrder(); }, [findOrder, orderNumber]);

  useEffect(() => {
    if (!guestOrder?.id) return;
    const credentials = guestCredential(guestOrder.orderNumber);
    if (!credentials?.guestAccessToken) return;
    const guestAccessToken = credentials.guestAccessToken;
    let active = true;
    const refreshTracking = async () => {
      try {
        const response = await apiRequest<{ tracking: Tracking }>(
          `/deliveries/guest/orders/${encodeURIComponent(guestOrder.id)}/tracking`,
          {
            headers: { "x-guest-order-token": guestAccessToken },
            credentials: "include",
          },
        );
        if (active) setTracking(response.tracking);
      } catch {
        // Keep the last successful tracking information visible if refresh is interrupted.
      }
    };
    const interval = window.setInterval(() => { void refreshTracking(); }, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [guestOrder?.id, guestOrder?.orderNumber]);

  const timeline = useMemo<TimelineItem[]>(() => {
    if (!tracking) return [];
    const items: TimelineItem[] = [{ id: "placed", label: "Order placed", at: tracking.createdAt, detail: tracking.orderNumber }];
    for (const payment of tracking.payments ?? []) {
      if (payment.paidAt) items.push({ id: "paid-" + payment.id, label: "Payment confirmed", at: payment.paidAt, detail: payment.provider + " · " + money(payment.amount, payment.currency) });
      if (payment.failedAt) items.push({ id: "failed-" + payment.id, label: "Payment attempt failed", at: payment.failedAt, detail: readable(payment.status) });
      if (payment.reconciliationAt) items.push({ id: "reconcile-" + payment.id, label: "Payment reconciliation required", at: payment.reconciliationAt, detail: "Payment verification is in progress." });
      if (payment.reconciledAt) items.push({ id: "reconciled-" + payment.id, label: "Payment reconciliation completed", at: payment.reconciledAt, detail: "Payment verification was completed." });
    }
    for (const pkg of tracking.fulfillment?.packages ?? []) {
      items.push({ id: "package-" + pkg.id, label: "Package prepared", at: pkg.createdAt, detail: pkg.trackingNumber ? "Tracking number: " + pkg.trackingNumber : "A package was created for your order." });
      const delivery = pkg.delivery;
      if (!delivery) continue;
      if (delivery.shippedAt) items.push({ id: "shipped-" + pkg.id, label: "Package dispatched", at: delivery.shippedAt, detail: pkg.trackingNumber ? "Tracking number: " + pkg.trackingNumber : "Your package left the warehouse." });
      for (const event of delivery.trackingEvents ?? []) {
        if (event.rawStatus === "LOCATION_UPDATE" || (event.normalizedStatus === "DELIVERED" && delivery.deliveredAt)) continue;
        items.push({ id: "event-" + event.id, label: readable(event.normalizedStatus ?? event.rawStatus), at: event.occurredAt, detail: [event.source === "COURIER_API" ? "Courier tracking update" : readable(event.source), locationText(event.location)].filter(Boolean).join(" · ") });
      }
      for (const [index, attempt] of (delivery.attempts ?? []).entries()) items.push({ id: "attempt-" + pkg.id + "-" + index, label: "Delivery attempt: " + readable(attempt.status), at: attempt.attemptedAt, detail: attempt.notes ?? "A delivery attempt was recorded." });
      if (delivery.deliveredAt) items.push({ id: "delivered-" + pkg.id, label: "Package delivered", at: delivery.deliveredAt, detail: "This package was marked as delivered." });
    }
    for (const item of tracking.returnRequests ?? []) {
      items.push({ id: "return-" + item.id, label: "Return requested", at: item.requestedAt, detail: "A return request was submitted." });
      if (item.reviewedAt) items.push({ id: "return-review-" + item.id, label: "Return reviewed", at: item.reviewedAt, detail: "Return status: " + readable(item.status) });
    }
    for (const refund of tracking.refunds ?? []) {
      items.push({ id: "refund-" + refund.id, label: "Refund initiated", at: refund.createdAt, detail: money(refund.amount, refund.currency) + " · " + readable(refund.status) });
      if (refund.processedAt) items.push({ id: "refund-processed-" + refund.id, label: refund.status === "SUCCESS" ? "Refund completed" : "Refund update", at: refund.processedAt, detail: money(refund.amount, refund.currency) + " · " + readable(refund.status) });
    }
    return items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  }, [tracking]);

  const latestGps = useMemo(() => {
    const events = (tracking?.fulfillment?.packages ?? []).flatMap((pkg) =>
      (pkg.delivery?.trackingEvents ?? [])
        .filter((event) => event.rawStatus === "LOCATION_UPDATE" && locationText(event.location))
        .map((event) => ({ ...event, packageId: pkg.id })),
    );
    return events.sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime())[0] ?? null;
  }, [tracking]);
  const gpsLocation = latestGps?.location && typeof latestGps.location === "object"
    ? latestGps.location as Record<string, unknown>
    : null;
  const gpsLatitude = typeof gpsLocation?.latitude === "number" ? gpsLocation.latitude : Number(gpsLocation?.latitude);
  const gpsLongitude = typeof gpsLocation?.longitude === "number" ? gpsLocation.longitude : Number(gpsLocation?.longitude);
  const hasGpsCoordinates = Number.isFinite(gpsLatitude) && Number.isFinite(gpsLongitude);

  return (
    <main style={{ minHeight: "55vh", background: "#f8f9fb", padding: "40px 20px 64px" }}>
      <section style={{ maxWidth: 760, margin: "0 auto", padding: 28, background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#17365d", marginBottom: 18 }}><Package size={22}/><strong>Track your order</strong></div>
        {loading ? <p style={{ color: "#667085" }}>Finding your order…</p> : error ? <>
          <h1 style={{ color: "#142b49", fontSize: 23, margin: "0 0 10px" }}>Order details unavailable</h1>
          <p role="alert" style={{ color: "#667085", lineHeight: 1.6 }}>{error}</p>
          <button type="button" onClick={() => void findOrder()} style={{ display: "inline-flex", alignItems: "center", gap: 8, border: 0, borderRadius: 8, padding: "11px 16px", background: "#f07824", color: "#fff", fontWeight: 700, cursor: "pointer" }}><RefreshCw size={16}/> Try again</button>
        </> : guestOrder && tracking ? <>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
            <div><p style={{ color: "#a65b1b", fontSize: 12, fontWeight: 800, letterSpacing: ".08em", margin: "0 0 6px" }}>GUEST ORDER</p><h1 style={{ color: "#142b49", fontSize: 24, margin: 0 }}>{guestOrder.orderNumber}</h1><p style={{ color: "#667085", margin: "6px 0 0" }}>Placed {dateTime(guestOrder.createdAt)}</p></div>
            <span style={{ color: "#087f5b", background: "#087f5b12", borderRadius: 999, padding: "8px 13px", fontSize: 13, fontWeight: 800 }}>{readable(guestOrder.status)}</span>
          </div>
          <div style={{ marginTop: 18, padding: 16, background: "#f8f9fb", borderRadius: 12 }}><span style={{ color: "#667085", fontSize: 13 }}>Order total</span><strong style={{ display: "block", color: "#142b49", fontSize: 22, marginTop: 4 }}>{money(guestOrder.totalAmount, guestOrder.currency)}</strong></div>
          {guestOrder.items?.length ? <div style={{ marginTop: 22 }}><h2 style={{ color: "#142b49", fontSize: 17 }}>Items ordered</h2>{guestOrder.items.map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: "1px solid #edf0f4" }}><span style={{ color: "#344054" }}>{item.productName} × {item.quantity}</span><strong style={{ color: "#142b49" }}>{money(item.totalPrice, guestOrder.currency)}</strong></div>)}</div> : null}
          {latestGps && hasGpsCoordinates ? <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 22, padding: 14, background: "#eef8f2", border: "1px solid #d7eee0", borderRadius: 12 }}>
            <div>
              <strong style={{ display: "block", color: "#176b45", fontSize: 13 }}>Latest driver location</strong>
              <span style={{ display: "block", color: "#475467", fontSize: 12, marginTop: 4 }}>{gpsLatitude.toFixed(5)}, {gpsLongitude.toFixed(5)}{typeof gpsLocation?.accuracyM === "number" ? ` · ±${Math.round(gpsLocation.accuracyM)} m accuracy` : ""}</span>
              <span style={{ display: "block", color: "#667085", fontSize: 11, marginTop: 3 }}>Updated {dateTime(latestGps.occurredAt)}</span>
            </div>
            <a href={`https://www.google.com/maps?q=${gpsLatitude},${gpsLongitude}`} target="_blank" rel="noopener noreferrer" style={{ color: "#176b45", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>View map</a>
          </div> : null}
          {latestGps && hasGpsCoordinates ? <DriverLiveMap latitude={gpsLatitude} longitude={gpsLongitude} occurredAt={latestGps.occurredAt} accuracyM={typeof gpsLocation?.accuracyM === "number" ? gpsLocation.accuracyM : undefined} /> : null}
          <div style={{ marginTop: 28 }}><h2 style={{ display: "flex", alignItems: "center", gap: 9, color: "#142b49", fontSize: 18 }}><Truck size={19}/> Order timeline</h2>
            {timeline.length ? <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>{timeline.map((item, index) => <li key={item.id} style={{ display: "grid", gridTemplateColumns: "24px 1fr", gap: 12, paddingBottom: 20 }}><span style={{ display: "flex", justifyContent: "center", color: index === timeline.length - 1 ? "#f07824" : "#087f5b" }}>{index === timeline.length - 1 ? <Clock3 size={19}/> : <CheckCircle2 size={19}/>}</span><div><strong style={{ color: "#142b49" }}>{item.label}</strong><p style={{ color: "#667085", fontSize: 13, margin: "4px 0" }}>{dateTime(item.at)}</p><p style={{ color: "#667085", fontSize: 13, margin: 0 }}>{item.detail}</p></div></li>)}</ol> : <p style={{ color: "#667085" }}>No tracking events have been recorded yet.</p>}
          </div>
          <p style={{ color: "#667085", fontSize: 12, marginTop: 12 }}>Your guest tracking access is limited to this browser session. Keep this tab available to return to your order.</p>
          <button type="button" onClick={() => { const credentials = guestCredential(guestOrder.orderNumber); if (credentials) window.dispatchEvent(new CustomEvent("ccb:open-support-chat", { detail: { orderId: guestOrder.id, guestOrderAccessToken: credentials.guestAccessToken } })); }} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 18, padding: "11px 15px", border: 0, borderRadius: 9, background: "#f07824", color: "#fff", fontWeight: 700, cursor: "pointer" }}><Headphones size={16}/> Get help with this order</button>
        </> : <p style={{ color: "#667085" }}>Opening your order details…</p>}
        <div style={{ marginTop: 22 }}><Link href="/products" style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#17365d", textDecoration: "none", fontWeight: 600 }}><ArrowLeft size={16}/> Continue shopping</Link></div>
      </section>
    </main>
  );
}
