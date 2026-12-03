"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Package, Truck, CreditCard, MapPin, RefreshCw } from "lucide-react";
import { apiRequest, restoreAuthSession } from "@/lib/api/client";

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
type OrdersResponse = { orders: OrderRecord[] };

const money = (value: number | string, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(Number(value));
const dateTime = (value: string) =>
  new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function CustomerOrderDetailsPage() {
  const params = useParams<{ orderId: string }>();
  const router = useRouter();
  const orderId = params.orderId;
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadOrder() {
    setLoading(true);
    setError("");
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

  const statusColor = order?.status === "CONFIRMED" || order?.status === "COMPLETED"
    ? "#087f5b"
    : order?.status === "CANCELLED" ? "#b42318" : "#9a5b08";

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
                <span style={{ color: statusColor, background: statusColor + "12", borderRadius: 999, padding: "8px 13px", fontSize: 13, fontWeight: 800 }}>{order.status.replaceAll("_", " ")}</span>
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
                  <div style={{ textAlign: "right" }}><strong style={{ color: "#142b49" }}>{money(payment.amount, payment.currency)}</strong><p style={{ color: payment.status === "SUCCESS" ? "#087f5b" : "#667085", fontSize: 12, fontWeight: 700, margin: "4px 0 0" }}>{payment.status.replaceAll("_", " ")}</p></div>
                </div>
              )) : <p style={{ color: "#667085" }}>No payment attempts are recorded for this order.</p>}
            </section>

            <section style={{ background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16, padding: 24 }}>
              <h2 style={{ display: "flex", alignItems: "center", gap: 10, color: "#142b49", fontSize: 18, margin: "0 0 14px" }}><Truck size={19} /> Fulfilment and delivery</h2>
              {order.fulfillment ? <div style={{ color: "#475467" }}>
                <p style={{ marginTop: 0 }}>Fulfilment status: <strong>{order.fulfillment.status.replaceAll("_", " ")}</strong></p>
                {order.fulfillment.packages.length ? order.fulfillment.packages.map((pkg) => <div key={pkg.id} style={{ background: "#f8f9fb", borderRadius: 10, padding: 14, marginTop: 10 }}><strong>Package {pkg.trackingNumber ? "· " + pkg.trackingNumber : ""}</strong><p style={{ margin: "5px 0 0", fontSize: 13 }}>Package status: {pkg.status.replaceAll("_", " ")}{pkg.delivery ? " · Delivery: " + pkg.delivery.status.replaceAll("_", " ") : ""}</p></div>) : <p>No packages have been assigned yet.</p>}
              </div> : <p style={{ color: "#667085", margin: 0 }}>Your order is awaiting fulfilment. Delivery updates will appear here when available.</p>}
              <Link href={"/track-order?order=" + encodeURIComponent(order.orderNumber)} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 16, color: "#17365d", fontWeight: 700, textDecoration: "none" }}><MapPin size={16} /> Track this order</Link>
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
