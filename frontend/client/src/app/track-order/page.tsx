"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Package, RefreshCw } from "lucide-react";
import { apiRequest, restoreAuthSession } from "@/lib/api/client";

type OrderSummary = { id: string; orderNumber: string };
type OrdersResponse = { orders: OrderSummary[] };

export default function TrackOrderPage() {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setOrderNumber(params.get("order")?.trim() ?? "");
  }, []);

  const findOrder = useCallback(async () => {
    if (orderNumber === null) return;
    if (!orderNumber) {
      setError("The order number is missing from this link.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const authenticated = await restoreAuthSession();
      if (!authenticated) {
        router.replace("/login?redirect=" + encodeURIComponent("/track-order?order=" + orderNumber));
        return;
      }

      const response = await apiRequest<OrdersResponse>("/orders?page=1&limit=50", {
        authenticated: true,
      });
      const order = response.orders?.find((item) => item.orderNumber === orderNumber);
      if (!order) {
        setError("We couldn't find this order in the signed-in account. Please sign in with the account used to place the order.");
        return;
      }
      router.replace("/account/orders/" + encodeURIComponent(order.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't retrieve this order. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [orderNumber, router]);

  useEffect(() => {
    if (orderNumber !== null) void findOrder();
  }, [findOrder, orderNumber]);

  return (
    <main style={{ minHeight: "55vh", background: "#f8f9fb", padding: "48px 20px" }}>
      <section style={{ maxWidth: 620, margin: "0 auto", padding: 32, background: "#fff", border: "1px solid #e7eaf0", borderRadius: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#17365d", marginBottom: 18 }}>
          <Package size={22} />
          <strong>Track your order</strong>
        </div>
        {loading ? (
          <p style={{ color: "#667085" }}>Finding your order…</p>
        ) : error ? (
          <>
            <h1 style={{ color: "#142b49", fontSize: 23, margin: "0 0 10px" }}>Order details unavailable</h1>
            <p role="alert" style={{ color: "#667085", lineHeight: 1.6 }}>{error}</p>
            <button type="button" onClick={() => void findOrder()} style={{ display: "inline-flex", alignItems: "center", gap: 8, border: 0, borderRadius: 8, padding: "11px 16px", background: "#f07824", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
              <RefreshCw size={16} /> Try again
            </button>
          </>
        ) : (
          <p style={{ color: "#667085" }}>Opening your order details…</p>
        )}
        <div style={{ marginTop: 22 }}>
          <Link href="/account?section=orders" style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#17365d", textDecoration: "none", fontWeight: 600 }}>
            <ArrowLeft size={16} /> Back to my orders
          </Link>
        </div>
      </section>
    </main>
  );
}
