"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";

export default function ResetPasswordPage() {
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [visible,setVisible]=useState(false);
  const [notice,setNotice]=useState("");
  function handleSubmit(event:FormEvent<HTMLFormElement>){event.preventDefault();setNotice("The staff password-reset endpoint is not available yet. No password has been changed.");}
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
          <button disabled={!password || password!==confirm} className="h-14 w-full rounded-xl bg-[#102B68] text-sm font-semibold text-white transition hover:bg-[#173B83] disabled:cursor-not-allowed disabled:opacity-50" type="submit">Save new password</button>
          {notice && <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">{notice}</p>}
        </form>
        <div className="mt-8 flex items-start justify-center gap-2 text-center text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0"/>Protected access · Authorized team members only</div>
      </section>
    </main>
  );
}
