"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";

function BrandCart() {
  return <svg viewBox="0 0 76 58" aria-hidden="true" className="h-11 w-[58px] shrink-0"><path d="M4 12h10l7 29h38l9-23H22" fill="none" stroke="#F97316" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/><path d="M7 5h9l3 9M29 48a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM56 48a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" fill="none" stroke="#F8FAFC" strokeWidth="4" strokeLinecap="round"/><path d="M0 18h12M2 27h12" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round"/></svg>;
}

function OperationsScene() {
  return <svg viewBox="0 0 832 876" role="img" aria-label="ClickClickBuy warehouse team and delivery van illustration" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="night" x1="0" y1="0" x2=".9" y2="1"><stop stopColor="#102A50"/><stop offset="1" stopColor="#071A35"/></linearGradient><linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#D9E9FF"/><stop offset="1" stopColor="#8FB5E6"/></linearGradient><linearGradient id="van" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#FFF"/><stop offset="1" stopColor="#C8DDF5"/></linearGradient></defs>
    <rect width="832" height="876" fill="url(#night)"/><g transform="translate(-62 80) scale(1.15)">
    <path d="M0 590c135-65 226-22 343-53 140-37 302-46 489 18v321H0Z" fill="#102B51"/><path d="M0 644c145-60 241-29 368-63 155-42 296-32 464 15" fill="none" stroke="#426B9D" strokeWidth="3" strokeDasharray="12 15" opacity=".65"/>
    <path d="M622 358c42-63 112-77 210-42v96H600c-9-19 1-38 22-54Z" fill="#173B6B"/><path d="M0 490c30-40 64-48 98-21 17-27 54-20 67 13 31 1 48 24 40 52H0Z" fill="#4C9A82"/><path d="M0 530c34-26 66-27 97-4 26-24 57-13 70 13H0Z" fill="#64B28F"/>
    <g fill="none" stroke="#5684BB" strokeWidth="3" opacity=".7" strokeDasharray="7 10"><path d="M166 399 314 341 468 365 620 442 725 510"/></g>
    <g fill="#2C568B" stroke="#6F9DD7" strokeWidth="3"><circle cx="166" cy="399" r="42"/><circle cx="314" cy="341" r="42"/><circle cx="468" cy="365" r="42"/><circle cx="620" cy="442" r="42"/><circle cx="725" cy="510" r="42"/></g>
    <g fill="none" stroke="#E4F1FF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M143 389h43l-7 24h-29l-7-31h-10m22 38a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm25 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m291 329 22-13 23 13-23 13-22-13Zm0 0v28l22 13 23-13v-28m-23 13v28"/><path d="M446 351h34v24h-34zm34 7h15l12 14v3h-27m-25 4a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm43 0a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z"/><path d="M600 443v-9a20 20 0 0 1 40 0v9m-45-1v12h10v-12m35 0v12h10v-12m-25 22h15"/><path d="M705 528v-19h10v19m7 0v-32h10v32m7 0v-42h10v42"/></g>
    <g><path d="M-18 608 272 473 564 600v276H-18Z" fill="url(#wall)" stroke="#BBD5F4" strokeWidth="5"/><path d="M-18 608 272 473 564 600" fill="none" stroke="#F1F7FF" strokeWidth="12"/><path d="M52 616h163v260H52z" fill="#244B7D"/><path d="M248 616h266v260H248z" fill="#112E54"/><path d="M270 638h220v214H270z" fill="#254A78"/><path d="M284 650h192" stroke="#FFB24C" strokeWidth="7"/><g fill="#B77A4C" stroke="#8E5A36" strokeWidth="3"><path d="M294 682h62v75h-62zm0 0 18-15h62l-18 15zM356 682l18-15v75l-18 15z"/><path d="M393 690h72v68h-72zm0 0 18-15h72l-18 15zM465 690l18-15v68l-18 15z"/></g></g>
    <g><path d="M548 690h214l70 72v114H548Z" fill="url(#van)" stroke="#AFCBEA" strokeWidth="5"/><path d="M762 690v72h70" fill="#D8E8F8" stroke="#AFCBEA" strokeWidth="5"/><path d="M572 716h100v52H572z" fill="#DCEBFA"/><path d="M592 742h57" stroke="#F97316" strokeWidth="7" strokeLinecap="round"/><path d="M568 793h239" stroke="#183A65" strokeWidth="7"/><circle cx="612" cy="864" r="27" fill="#0B203F"/><circle cx="612" cy="864" r="11" fill="#B9D2EF"/><circle cx="773" cy="864" r="27" fill="#0B203F"/><circle cx="773" cy="864" r="11" fill="#B9D2EF"/></g>
    <g><path d="M116 876v-132c0-28 21-49 48-49h19c27 0 48 21 48 49v132Z" fill="#F97316"/><path d="M145 704c0-31 21-53 47-53 27 0 48 22 48 53v14h-95Z" fill="#0B1A32"/><path d="M146 753h90v18h-90zm0 55h90v18h-90z" fill="#F7FAFF"/><path d="M197 727c29-7 46 11 48 34l-13 37-39-14-11-34Z" fill="#C77D55"/><path d="M223 735c19-10 34-2 39 14l-8 31-25-4Z" fill="#D18B63"/><path d="M235 781h34l18 24-8 14-33-19Z" fill="#E1A37A"/><path d="M268 795 301 770l14 10-28 35Z" fill="#0D2B50"/><rect x="285" y="774" width="45" height="29" rx="6" fill="#152D4B"/><path d="M292 779h31v15h-31z" fill="#55B6D6"/><path d="M115 824H0v52h115Z" fill="#244B7D"/></g>
    <g><circle cx="548" cy="746" r="15" fill="#C77D55"/><path d="M535 764h28l8 65h-41Z" fill="#F97316"/><path d="m539 820-19 52h14l25-44 13 48h15l-9-72Z" fill="#102B51"/><path d="M561 774h32l31 27-8 12-37-18-18 4Z" fill="#C77D55"/><path d="M592 794h56v32h-56z" fill="#B77A4C" stroke="#8E5A36" strokeWidth="3"/></g>
    <g fill="#F97316"><circle cx="276" cy="599" r="6"/><circle cx="465" cy="618" r="6"/></g>
    </g>
  </svg>;
}

function MicrosoftMark() {
  return <span aria-hidden="true" className="grid h-[18px] w-[18px] grid-cols-2 gap-[2px]"><i className="bg-[#F25022]"/><i className="bg-[#7FBA00]"/><i className="bg-[#00A4EF]"/><i className="bg-[#FFB900]"/></span>;
}

export default function StaffLoginPage() {
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [showPassword,setShowPassword]=useState(false);
  const [notice,setNotice]=useState("");
  function handleSubmit(event:FormEvent<HTMLFormElement>){event.preventDefault();setNotice("The sign-in interface is ready. Staff authentication will be connected in the next implementation step.");}

  return <main className="min-h-screen w-full bg-white">
    <div className="grid min-h-screen w-full overflow-hidden bg-white lg:grid-cols-[53.4%_46.6%]">
      <section className="relative isolate min-h-screen overflow-hidden bg-[#0D2445] text-white">
        <OperationsScene/><div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#071A35]/10"/>
        <div className="absolute left-[8%] right-[7%] top-[5.5%] z-10 flex items-center gap-3"><BrandCart/><div><div className="whitespace-nowrap text-[clamp(21px,2.1vw,34px)] font-bold italic leading-none tracking-[-.045em]">ClickClick<span className="text-[#F97316]">Buy</span></div><div className="mt-2 flex items-center gap-2 text-[clamp(9px,.8vw,13px)] font-medium uppercase tracking-[.25em] text-blue-100/85"><span className="h-px w-5 bg-blue-200/60"/>Operations Workspace<span className="h-px w-5 bg-blue-200/60"/></div></div></div>
        <div className="absolute left-[8%] right-[7%] top-[18%] z-10 max-w-[700px]"><h2 className="text-[clamp(30px,2.6vw,44px)] font-bold leading-[1.12] tracking-[-.045em] text-white"><span className="block whitespace-nowrap">Commerce operations.</span><span className="block whitespace-nowrap">One <span className="text-[#F97316]">connected team.</span></span></h2><p className="mt-4 max-w-[560px] text-[clamp(15px,1.15vw,18px)] leading-[1.55] text-blue-100/90">Manage orders, inventory, deliveries, customer support and more — all in one secure workspace.</p></div>
        <div className="absolute bottom-[4.5%] left-[8%] z-10 flex items-center gap-2 text-[13px] text-blue-100/75"><ShieldCheck size={16}/>A connected workspace for every operation.</div>
      </section>
      <section className="flex min-h-screen items-center justify-center bg-white px-8 py-14 sm:px-12 lg:px-[12%] lg:py-10">
        <div className="w-full max-w-[424px]">
          <header className="mb-7"><h1 className="text-[36px] font-bold leading-[1.15] tracking-[-.045em] text-[#102344] sm:text-[38px]">Welcome back.</h1><p className="mt-2.5 max-w-[390px] text-[18px] leading-[1.4] text-[#64748B]">Sign in to continue managing your work across ClickClickBuy.</p></header>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div><label htmlFor="work-email" className="mb-2 block text-[14px] font-semibold text-[#18263B]">Work email</label><div className="flex h-[46px] items-center gap-3 rounded-[8px] border border-[#D1D7E0] bg-white px-4 transition focus-within:border-[#315F9F] focus-within:ring-2 focus-within:ring-blue-100"><Mail size={20} className="shrink-0 text-[#64748B]"/><input id="work-email" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@clickclickbuy.com" className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[#14233B] outline-none placeholder:text-[#7A8492]"/></div></div>
            <div><div className="mb-2 flex items-center justify-between gap-3"><label htmlFor="work-password" className="text-[14px] font-semibold text-[#18263B]">Password</label><Link href="/forgot-password" className="text-[14px] font-medium text-[#1556B8] hover:text-[#F97316]">Forgot password?</Link></div><div className="flex h-[46px] items-center gap-3 rounded-[8px] border border-[#D1D7E0] bg-white px-4 transition focus-within:border-[#315F9F] focus-within:ring-2 focus-within:ring-blue-100"><LockKeyhole size={20} className="shrink-0 text-[#64748B]"/><input id="work-password" type={showPassword?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[#14233B] outline-none placeholder:text-[#7A8492]"/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"} className="rounded p-1 text-[#64748B] hover:text-[#102344]">{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></div></div>
            <button type="submit" className="flex h-[50px] w-full items-center justify-center gap-3 rounded-[9px] bg-[#102B68] px-5 text-[15px] font-semibold text-white shadow-[0_7px_16px_-12px_rgba(16,43,104,.75)] transition hover:bg-[#173B83] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">Sign in to workspace<ArrowRight size={20}/></button>
            {notice&&<p role="status" className="rounded-lg bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900">{notice}</p>}
          </form>
          <div className="my-5 flex items-center gap-3 text-[14px] font-medium text-[#596579]"><span className="h-px flex-1 bg-[#D7DCE4]"/><span>or</span><span className="h-px flex-1 bg-[#D7DCE4]"/></div>
          <button type="button" onClick={()=>setNotice("Microsoft sign-in will be enabled after the organization identity provider is configured.")} className="flex h-[47px] w-full items-center justify-center gap-3 rounded-[8px] border border-[#CBD3DF] bg-[#F8FAFD] text-[14px] font-semibold text-[#1D2735] transition hover:bg-[#F0F4FA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"><MicrosoftMark/>Continue with Microsoft</button>
          <div className="mt-7 flex items-start justify-center gap-2 text-center text-[13px] leading-5 text-[#5D6879]"><ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#315F9F]"/><span>Protected access · Authorized team members only</span></div>
        </div>
      </section>
    </div>
  </main>;
}
