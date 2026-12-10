"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";

export default function ResetPasswordPage() {
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [visible,setVisible]=useState(false);
  const [notice,setNotice]=useState("");
  const [token,setToken]=useState("");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    setToken(value);
    if (value) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  async function handleSubmit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if (!token) { setError("This password reset link is missing or invalid. Request a new link."); return; }
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const baseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\/$/, "");
      const response = await fetch(baseUrl + "/api/v1/staff-auth/reset-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to reset your password. Request a new link.");
      setNotice(payload.message || "Password reset successfully. Please sign in.");
      setPassword("");
      setConfirm("");
      setToken("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reset your password. Request a new link.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F7FB] px-5 py-12">
      <section className="w-full max-w-[500px] rounded-2xl bg-white px-7 py-10 shadow-[0_20px_70px_-42px_rgba(15,35,68,.28)] sm:px-12">
        <Link href="/login" className="mb-12 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-[#1556B8]"><ArrowLeft size={17}/> Back to sign in</Link>
        <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#1556B8]"><LockKeyhole size={26}/></div>
        <p className="text-3xl font-bold tracking-tight text-[#102344]">Create a new password</p>
        <p className="mt-3 text-base leading-7 text-slate-500">Choose a strong password to secure your ClickClickBuy work account.</p>
        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-[#14233B]">New password</label>
            <div className="flex h-14 items-center gap-3 rounded-xl border border-slate-300 px-4 focus-within:border-[#315F9F] focus-within:ring-4 focus-within:ring-blue-100">
              <LockKeyhole size={19} className="text-slate-400"/>
              <input id="new-password" type={visible?"text":"password"} minLength={12} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters" className="min-w-0 flex-1 bg-transparent text-[15px] text-[#14233B] outline-none placeholder:text-slate-400"/>
              <button type="button" onClick={()=>setVisible(v=>!v)} aria-label={visible?"Hide password":"Show password"} className="text-slate-500">{visible?<EyeOff size={19}/>:<Eye size={19}/>}</button>
            </div>
          </div>
          <div>
            <label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold text-[#14233B]">Confirm password</label>
            <input id="confirm-password" type={visible?"text":"password"} minLength={12} required value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Enter your password again" className="h-14 w-full rounded-xl border border-slate-300 px-4 text-[15px] text-[#14233B] outline-none placeholder:text-slate-400 focus:border-[#315F9F] focus:ring-4 focus:ring-blue-100"/>
          </div>
          {password && confirm && password!==confirm && <p className="text-sm text-red-600">Passwords do not match.</p>}
          <button disabled={!token || !password || password!==confirm || loading} className="h-14 w-full rounded-xl bg-[#102B68] text-sm font-semibold text-white transition hover:bg-[#173B83] disabled:cursor-not-allowed disabled:opacity-50" type="submit">{loading ? "Saving…" : "Save new password"}</button>
          {!token && !notice && <p role="alert" className="rounded-lg bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">This reset link is missing or invalid. Request a new password reset email.</p>}
          {notice && <p role="status" className="rounded-lg bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900">{notice}</p>}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">{error}</p>}
        </form>
        <div className="mt-8 flex items-start justify-center gap-2 text-center text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0"/>Protected access · Authorized team members only</div>
      </section>
    </main>
  );
}
