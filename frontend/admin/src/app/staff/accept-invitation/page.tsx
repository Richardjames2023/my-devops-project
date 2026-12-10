"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";

export default function AcceptStaffInvitationPage() {
  const [firstName,setFirstName]=useState("");
  const [lastName,setLastName]=useState("");
  const [password,setPassword]=useState("");
  const [visible,setVisible]=useState(false);
  const [notice,setNotice]=useState("");
  function handleSubmit(event:FormEvent<HTMLFormElement>){event.preventDefault();setNotice("Invitation acceptance will be connected to the secure staff invitation session in the next integration step. Your details have not been submitted.");}
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F7FB] px-5 py-12">
      <section className="w-full max-w-[540px] rounded-2xl bg-white px-7 py-10 shadow-[0_20px_70px_-42px_rgba(15,35,68,.28)] sm:px-12">
        <Link href="/login" className="mb-10 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-[#1556B8]"><ArrowLeft size={17}/> Back to sign in</Link>
        <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#1556B8]"><UserRound size={26}/></div>
        <p className="text-3xl font-bold tracking-tight text-[#102344]">Set up your work account</p>
        <p className="mt-3 text-base leading-7 text-slate-500">You’ve been invited to join the ClickClickBuy team. Complete your details to activate your staff account.</p>
        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="first-name" className="mb-2 block text-sm font-semibold text-[#14233B]">First name</label><input id="first-name" autoComplete="given-name" required value={firstName} onChange={e=>setFirstName(e.target.value)} placeholder="First name" className="h-14 w-full rounded-xl border border-slate-300 px-4 text-[15px] text-[#14233B] outline-none placeholder:text-slate-400 focus:border-[#315F9F] focus:ring-4 focus:ring-blue-100"/></div>
            <div><label htmlFor="last-name" className="mb-2 block text-sm font-semibold text-[#14233B]">Last name</label><input id="last-name" autoComplete="family-name" required value={lastName} onChange={e=>setLastName(e.target.value)} placeholder="Last name" className="h-14 w-full rounded-xl border border-slate-300 px-4 text-[15px] text-[#14233B] outline-none placeholder:text-slate-400 focus:border-[#315F9F] focus:ring-4 focus:ring-blue-100"/></div>
          </div>
          <div>
            <label htmlFor="invite-password" className="mb-2 block text-sm font-semibold text-[#14233B]">Create password</label>
            <div className="flex h-14 items-center gap-3 rounded-xl border border-slate-300 px-4 focus-within:border-[#315F9F] focus-within:ring-4 focus-within:ring-blue-100"><LockKeyhole size={19} className="text-slate-400"/><input id="invite-password" type={visible?"text":"password"} minLength={12} autoComplete="new-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters" className="min-w-0 flex-1 bg-transparent text-[15px] text-[#14233B] outline-none placeholder:text-slate-400"/><button type="button" onClick={()=>setVisible(v=>!v)} aria-label={visible?"Hide password":"Show password"} className="text-slate-500">{visible?<EyeOff size={19}/>:<Eye size={19}/>}</button></div>
            <p className="mt-2 text-xs text-slate-500">Use at least 12 characters.</p>
          </div>
          <button className="h-14 w-full rounded-xl bg-[#102B68] text-sm font-semibold text-white transition hover:bg-[#173B83]" type="submit">Activate staff account</button>
          {notice && <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">{notice}</p>}
        </form>
        <div className="mt-8 flex items-start justify-center gap-2 text-center text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0"/>Secure invitation · Authorized team members only</div>
      </section>
    </main>
  );
}
