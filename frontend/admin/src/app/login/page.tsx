"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";

function OperationsIllustration() {
  return (
    <svg viewBox="0 0 720 480" role="img" aria-label="Illustration of connected warehouse, fulfilment and delivery operations" className="h-auto w-full">
      <defs>
        <linearGradient id="warehouse" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#DCEBFF" />
          <stop offset="1" stopColor="#91B7ED" />
        </linearGradient>
        <linearGradient id="road" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#183C70" />
          <stop offset="1" stopColor="#10294E" />
        </linearGradient>
      </defs>
      <circle cx="595" cy="102" r="150" fill="#173B70" opacity=".6" />
      <path d="M0 345 C130 290 240 320 350 300 S570 260 720 300 V480 H0Z" fill="url(#road)" />
      <path d="M0 375 C160 315 260 350 390 320 S590 290 720 325" fill="none" stroke="#5B83BA" strokeWidth="2" strokeDasharray="8 12" opacity=".65" />
      <g fill="#2D568B" stroke="#6C98D3" strokeWidth="2">
        <rect x="70" y="178" width="105" height="72" rx="22" />
        <rect x="260" y="130" width="105" height="72" rx="22" />
        <rect x="455" y="165" width="105" height="72" rx="22" />
      </g>
      <g fill="none" stroke="#B9D4F8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M96 211h52l-7 22h-35l-7-30h-9" /><circle cx="112" cy="242" r="4" /><circle cx="139" cy="242" r="4" />
        <path d="m292 155 21-11 22 11-22 12-21-12Z M292 155v25l21 12 22-12v-25 M313 167v25" />
        <path d="M480 194h42v25h-42z M522 202h16l12 13v4h-28z M490 226a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM538 226a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z" />
      </g>
      <g fill="none" stroke="#5F8EC8" strokeWidth="3" strokeDasharray="7 8">
        <path d="M175 210 260 166M365 166l90 35" />
      </g>
      <g>
        <path d="M40 335 235 255l200 80v145H40Z" fill="url(#warehouse)" stroke="#B5D1F3" strokeWidth="4" />
        <path d="M40 335 235 255l200 80" fill="none" stroke="#E5F0FF" strokeWidth="10" />
        <path d="M86 340h130v140H86z" fill="#244A7C" />
        <path d="M232 343h155v137H232z" fill="#17365F" />
        <path d="M246 357h125v108H246z" fill="#294F80" />
        <path d="M254 365h109" stroke="#F8B15A" strokeWidth="5" />
        <g fill="#B77A4C" stroke="#8D5B39" strokeWidth="2">
          <path d="M285 410h68v53h-68zM285 410l15-12h68l-15 12zM353 410l15-12v53l-15 12z" />
          <path d="M112 435h75v45h-75zM112 435l13-10h75l-13 10zM187 435l13-10v45l-13 10z" />
        </g>
      </g>
      <g transform="translate(430 365)">
        <path d="M0 35h165l38 42v47H0Z" fill="#F5F8FD" stroke="#B7D0EE" strokeWidth="3" />
        <path d="M165 35v42h38" fill="#D5E5F8" stroke="#B7D0EE" strokeWidth="3" />
        <path d="M24 50h103v43H24z" fill="#D8E8FA" />
        <path d="M40 71h58" stroke="#FD7A1A" strokeWidth="5" strokeLinecap="round" />
        <path d="M13 105h181" stroke="#1A3E6C" strokeWidth="5" />
        <circle cx="43" cy="125" r="14" fill="#10294E" /><circle cx="161" cy="125" r="14" fill="#10294E" />
        <circle cx="43" cy="125" r="6" fill="#B9D4F8" /><circle cx="161" cy="125" r="6" fill="#B9D4F8" />
      </g>
      <g transform="translate(500 270)" fill="none" stroke="#AFCBF0" strokeWidth="3" strokeLinecap="round">
        <path d="M0 22a22 22 0 0 1 44 0v13H0zM-5 30v10h10V30M39 30v10h10V30M22 57h13" />
      </g>
      <g fill="#FD7A1A">
        <circle cx="225" cy="298" r="5" /><circle cx="408" cy="310" r="5" />
      </g>
    </svg>
  );
}

export default function StaffLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("The sign-in interface is ready. Staff authentication will be connected in the next implementation step.");
  }

  return (
    <main className="min-h-screen bg-white lg:grid lg:grid-cols-[1.04fr_.96fr]">
      <section className="relative flex min-h-[420px] flex-col overflow-hidden bg-[#0B1E3A] px-7 py-8 text-white sm:px-12 lg:min-h-screen lg:px-[8%] lg:py-12">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_12%_85%,rgba(30,84,150,.42),transparent_48%),radial-gradient(ellipse_at_90%_10%,rgba(30,65,112,.35),transparent_42%)]" />
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FD7A1A] text-2xl font-bold text-white">C</div>
          <div>
            <div className="text-[25px] font-bold tracking-tight">ClickClick<span className="text-[#FD7A1A]">Buy</span></div>
            <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[.28em] text-blue-200">Operations Workspace</div>
          </div>
        </div>

        <div className="relative z-10 mt-12 max-w-[620px] lg:mt-[clamp(56px,10vh,112px)]">
          <p className="text-[clamp(30px,3.2vw,48px)] font-bold leading-[1.12] tracking-[-.04em]">
            Commerce operations.<br />One <span className="text-[#FD7A1A]">connected team.</span>
          </p>
          <p className="mt-5 max-w-[540px] text-base leading-7 text-blue-100/90 sm:text-lg">
            Manage orders, inventory, deliveries, customer support and more — all in one secure workspace.
          </p>
        </div>

        <div className="relative z-10 mx-auto mt-8 w-full max-w-[660px] flex-1 self-end lg:mt-3 lg:flex lg:items-end">
          <OperationsIllustration />
        </div>
        <div className="relative z-10 mt-3 flex items-center gap-2 text-xs text-blue-200/75">
          <ShieldCheck size={15} /> A connected workspace for every operation.
        </div>
      </section>

      <section className="flex min-h-[620px] items-center justify-center px-6 py-14 sm:px-12 lg:min-h-screen lg:px-[10%]">
        <div className="w-full max-w-[470px]">
          <div className="mb-10">
            <p className="text-4xl font-bold tracking-[-.04em] text-[#102344] sm:text-[42px]">Welcome back.</p>
            <p className="mt-4 max-w-[420px] text-base leading-7 text-slate-500 sm:text-lg">
              Sign in to continue managing your work across ClickClickBuy.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="work-email" className="mb-2 block text-sm font-semibold text-[#14233B]">Work email</label>
              <div className="flex h-[58px] items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 transition focus-within:border-[#315F9F] focus-within:ring-4 focus-within:ring-blue-100">
                <Mail size={20} className="shrink-0 text-slate-500" />
                <input id="work-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@clickclickbuy.com" className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[#14233B] outline-none placeholder:text-slate-400" />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="work-password" className="text-sm font-semibold text-[#14233B]">Password</label>
                <Link href="/forgot-password" className="text-sm font-medium text-[#1556B8] transition hover:text-[#FD7A1A]">Forgot password?</Link>
              </div>
              <div className="flex h-[58px] items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 transition focus-within:border-[#315F9F] focus-within:ring-4 focus-within:ring-blue-100">
                <LockKeyhole size={20} className="shrink-0 text-slate-500" />
                <input id="work-password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[#14233B] outline-none placeholder:text-slate-400" />
                <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"} className="rounded-md p-1 text-slate-500 hover:text-[#102344] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            <button type="submit" className="flex h-[58px] w-full items-center justify-center gap-3 rounded-xl bg-[#102B68] px-5 text-base font-semibold text-white shadow-[0_8px_18px_-12px_rgba(16,43,104,.7)] transition hover:bg-[#173B83] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
              Sign in to workspace <ArrowRight size={21} />
            </button>
            {notice && <p role="status" className="rounded-lg bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900">{notice}</p>}
          </form>

          <div className="my-8 flex items-center gap-4 text-sm text-slate-500">
            <span className="h-px flex-1 bg-slate-200" /><span>Authorized access only</span><span className="h-px flex-1 bg-slate-200" />
          </div>
          <div className="flex items-start justify-center gap-2 text-center text-sm leading-6 text-slate-500">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#315F9F]" />
            <span>Protected access · Authorized team members only</span>
          </div>
        </div>
      </section>
    </main>
  );
}
