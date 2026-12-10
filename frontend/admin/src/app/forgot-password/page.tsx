"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, ShieldCheck } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const baseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\\/$/, "");
      const response = await fetch(baseUrl + "/api/v1/staff-auth/forgot-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to submit your request. Please try again.");
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit your request. Please try again.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F7FB] px-5 py-12">
      <section className="w-full max-w-[500px] rounded-2xl bg-white px-7 py-10 shadow-[0_20px_70px_-42px_rgba(15,35,68,.28)] sm:px-12">
        <Link href="/login" className="mb-12 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-[#1556B8]"><ArrowLeft size={17}/> Back to sign in</Link>
        <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#1556B8]"><Mail size={26}/></div>
        <p className="text-3xl font-bold tracking-tight text-[#102344]">Reset your password</p>
        <p className="mt-3 text-base leading-7 text-slate-500">Enter the work email address associated with your ClickClickBuy staff account. We’ll guide you through the next step.</p>
        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label htmlFor="reset-email" className="mb-2 block text-sm font-semibold text-[#14233B]">Work email</label>
            <div className="flex h-14 items-center gap-3 rounded-xl border border-slate-300 px-4 focus-within:border-[#315F9F] focus-within:ring-4 focus-within:ring-blue-100">
              <Mail size={19} className="text-slate-400"/>
              <input id="reset-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@clickclickbuy.com" className="min-w-0 flex-1 bg-transparent text-[15px] text-[#14233B] outline-none placeholder:text-slate-400"/>
            </div>
          </div>
          <button disabled={loading} className="h-14 w-full rounded-xl bg-[#102B68] text-sm font-semibold text-white transition hover:bg-[#173B83] disabled:opacity-60" type="submit">{loading ? "Sending…" : "Continue"}</button>
          {submitted && <p role="status" className="rounded-lg bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900">If an eligible staff account exists for this email, password reset instructions will be sent.</p>}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">{error}</p>}
        </form>
        <div className="mt-8 flex items-start justify-center gap-2 text-center text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0"/>Protected access · Authorized team members only</div>
      </section>
    </main>
  );
}
