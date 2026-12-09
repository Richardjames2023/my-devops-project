"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock3, LoaderCircle, PackageCheck } from "lucide-react";
import { verifyCheckoutReturn } from "@/lib/api/checkout";

type Confirmation = {
  order?: { id?: string; orderNumber?: string; status?: string; totalAmount?: string | number; currency?: string };\n  orderId?: string;
  payment?: { status?: string };
  reconciliationRequired?: boolean;
  isGuest?: boolean;
};

function PaymentCallbackContent() {
  const params = useSearchParams();
  const reference = params.get("reference") ?? params.get("trxref") ?? "";
  const started = useRef(false);
  const [state, setState] = useState<"checking" | "success" | "review" | "error">("checking");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void verifyCheckoutReturn(reference)
      .then((result) => {
        const data = result as Confirmation;
        setConfirmation(data);
        setState(data.reconciliationRequired || data.payment?.status !== "SUCCESS" ? "review" : "success");
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "We could not verify this payment yet.");
        setState("error");
      });
  }, [reference]);

  return (
    <main className="checkout-flow">
      <section className={`checkout-result-card ${state === "success" ? "is-success" : state === "error" ? "is-failed" : ""}`}>
        <div className="checkout-result-icon">
          {state === "checking" ? <LoaderCircle size={34} className="animate-spin"/> : state === "success" ? <CheckCircle2 size={34}/> : state === "review" ? <Clock3 size={34}/> : <AlertCircle size={34}/>}
        </div>
        {state === "checking" ? (
          <>
            <h1>Verifying your payment</h1>
            <p>Please wait while ClickClickBuy confirms the transaction directly with Paystack. Do not refresh this page.</p>
          </>
        ) : state === "success" ? (
          <>
            <span className="checkout-result-demo-label">PAYMENT VERIFIED</span>
            <h1>Thank you for your order</h1>
            <p>Your payment has been verified by Paystack and recorded by ClickClickBuy.</p>
            <div className="checkout-result-reference"><span>Order number</span><strong>{confirmation?.order?.orderNumber ?? "Confirmed"}</strong></div>
            {confirmation?.order?.totalAmount && <div className="checkout-result-reference"><span>Order total</span><strong>{new Intl.NumberFormat("en-NG", { style: "currency", currency: confirmation?.order?.currency ?? "NGN" }).format(Number(confirmation.order.totalAmount))}</strong></div>}
            <div className="checkout-result-next"><CheckCircle2 size={18}/><span>Payment status: {confirmation?.payment?.status ?? "SUCCESS"}</span></div>
            <div className="checkout-result-actions">{confirmation?.isGuest ? <Link href={confirmation.orderId ? `/track-order?order=${encodeURIComponent(confirmation.order?.orderNumber ?? "")}` : "/products"}>Track your order <PackageCheck size={16}/></Link> : <Link href="/account">View your account <PackageCheck size={16}/></Link>}<Link href="/products">Continue shopping</Link></div>
          </>
        ) : state === "review" ? (
          <>
            <h1>Payment received — order under review</h1>
            <p>Paystack reported a payment, but ClickClickBuy requires a manual reconciliation before confirming fulfilment. Please contact support and quote the order number below.</p>
            <div className="checkout-result-reference"><span>Order number</span><strong>{confirmation?.order?.orderNumber ?? "Pending review"}</strong></div>
            <div className="checkout-result-actions">{confirmation?.isGuest ? <Link href={confirmation.orderId ? `/track-order?order=${encodeURIComponent(confirmation.order?.orderNumber ?? "")}` : "/products"}>Track your order</Link> : <Link href="/account">View your account</Link>}<Link href="/products">Continue shopping</Link></div>
          </>
        ) : (
          <>
            <h1>We could not confirm your payment yet</h1>
            <p>{error ?? "The payment status is not confirmed. This does not necessarily mean the payment failed. Please do not pay again until the transaction has been checked."}</p>
            {reference && <div className="checkout-result-reference"><span>Paystack reference</span><strong>{reference}</strong></div>}
            <div className="checkout-result-next is-error"><AlertCircle size={18}/><span>Order status has not been marked as paid by this page.</span></div>
            <div className="checkout-result-actions"><Link href={`/payment/callback?reference=${encodeURIComponent(reference)}`}>Try verification again</Link><Link href="/cart">Return to basket</Link></div>
          </>
        )}
      </section>
    </main>
  );
}

export default function PaymentCallbackPage() {
  return <Suspense fallback={<main className="checkout-flow"><p>Loading payment confirmation…</p></main>}><PaymentCallbackContent/></Suspense>;
}
