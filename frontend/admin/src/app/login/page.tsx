"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from "lucide-react";

function BrandMark() {
  return (
    <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-[#F97316] shadow-[0_8px_24px_-10px_rgba(249,115,22,.8)]">
      <svg viewBox="0 0 32 32" aria-hidden="true" className="h-7 w-7">
        <path
          d="M4 8h5l3.2 13h12.2L28 11H10"
          fill="none"
          stroke="white"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="14" cy="26" r="1.8" fill="white" />
        <circle cx="23" cy="26" r="1.8" fill="white" />
      </svg>
    </span>
  );
}

function MicrosoftMark() {
  return (
    <span aria-hidden="true" className="grid h-[18px] w-[18px] grid-cols-2 gap-[2px]">
      <i className="bg-[#F25022]" />
      <i className="bg-[#7FBA00]" />
      <i className="bg-[#00A4EF]" />
      <i className="bg-[#FFB900]" />
    </span>
  );
}

export default function StaffLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(
      "The sign-in interface is ready. Staff authentication will be connected in the next implementation step.",
    );
  }

  return (
    <main className="min-h-screen bg-white lg:grid lg:min-h-screen lg:grid-cols-[minmax(0,0.92fr)_minmax(520px,1.08fr)]">
      <section className="relative isolate flex min-h-[330px] flex-col overflow-hidden bg-[#0D2445] px-7 py-8 text-white sm:min-h-[390px] sm:px-12 sm:py-10 lg:min-h-screen lg:px-[11%] lg:py-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-36 h-[440px] w-[440px] rounded-full border border-white/[0.08]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-[310px] w-[310px] rounded-full border border-white/[0.09]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-52 -left-28 h-[460px] w-[460px] rounded-full bg-[#173B6B]/70 blur-[2px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[17%] right-[13%] h-24 w-24 rounded-full bg-[#F97316]/10 blur-2xl"
        />

        <div className="relative z-10 flex items-center gap-3">
          <BrandMark />
          <div>
            <div className="text-[25px] font-bold italic leading-none tracking-[-.055em]">
              ClickClick<span className="text-[#F97316]">Buy</span>
            </div>
            <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[.23em] text-blue-100/75">
              Operations workspace
            </div>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-[560px] py-12 lg:py-0">
          <div className="mb-6 flex items-center gap-2">
            <span className="h-px w-8 bg-[#F97316]" />
            <span className="text-[11px] font-semibold uppercase tracking-[.24em] text-blue-100/75">
              One workspace. Every operation.
            </span>
          </div>
          <h2 className="max-w-[540px] text-[clamp(38px,4.2vw,64px)] font-semibold leading-[1.04] tracking-[-.055em]">
            Keep your
            <br />
            business moving<span className="text-[#F97316]">.</span>
          </h2>
          <p className="mt-6 max-w-[430px] text-[15px] leading-7 text-blue-100/80 sm:text-[16px]">
            A single place for your team to manage orders, inventory, deliveries
            and customer experience with clarity and control.
          </p>
          <div className="mt-9 flex flex-wrap gap-2">
            {["Orders", "Inventory", "Delivery", "Customer care"].map((item) => (
              <span
                key={item}
                className="rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-[12px] font-medium text-blue-50/90 backdrop-blur-sm"
              >
                {item}
              </span>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-[12px] text-blue-100/65">
          <ShieldCheck size={16} />
          <span>Secure access for your operations team</span>
        </div>
      </section>

      <section className="flex min-h-[620px] items-center justify-center bg-white px-6 py-14 sm:px-12 lg:min-h-screen lg:px-16">
        <div className="w-full max-w-[420px]">
          <header className="mb-9">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[.2em] text-[#D96A20]">
              Staff portal
            </p>
            <h1 className="text-[34px] font-semibold leading-[1.12] tracking-[-.045em] text-[#102344] sm:text-[38px]">
              Welcome back
            </h1>
            <p className="mt-3 text-[15px] leading-6 text-[#687589]">
              Sign in with your work account to access your workspace.
            </p>
          </header>

          <form
            onSubmit={handleSubmit}
            className="space-y-5"
          >
            <div>
              <label
                htmlFor="work-email"
                className="mb-2 block text-[13px] font-semibold text-[#26354A]"
              >
                Work email
              </label>
              <div className="flex h-[50px] items-center gap-3 rounded-[9px] border border-[#DCE2EA] bg-white px-4 transition focus-within:border-[#315F9F] focus-within:ring-4 focus-within:ring-[#315F9F]/[0.08]">
                <Mail size={18} className="shrink-0 text-[#8793A4]" />
                <input
                  id="work-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@clickclickbuy.com"
                  className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-[#14233B] outline-none placeholder:text-[#9AA4B2]"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label
                  htmlFor="work-password"
                  className="text-[13px] font-semibold text-[#26354A]"
                >
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-[13px] font-semibold text-[#2459A6] transition hover:text-[#D96A20]"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="flex h-[50px] items-center gap-3 rounded-[9px] border border-[#DCE2EA] bg-white px-4 transition focus-within:border-[#315F9F] focus-within:ring-4 focus-within:ring-[#315F9F]/[0.08]">
                <LockKeyhole size={18} className="shrink-0 text-[#8793A4]" />
                <input
                  id="work-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-[#14233B] outline-none placeholder:text-[#9AA4B2]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="rounded p-1 text-[#8793A4] transition hover:text-[#102344]"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="flex h-[51px] w-full items-center justify-center gap-3 rounded-[9px] bg-[#102B68] px-5 text-[14px] font-semibold text-white shadow-[0_9px_22px_-14px_rgba(16,43,104,.8)] transition hover:bg-[#173B83] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315F9F]"
            >
              Sign in to workspace
              <ArrowRight size={18} />
            </button>

            {notice && (
              <p
                role="status"
                className="rounded-lg bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900"
              >
                {notice}
              </p>
            )}
          </form>

          <div className="my-6 flex items-center gap-4 text-[12px] font-medium text-[#929CAB]">
            <span className="h-px flex-1 bg-[#E6EAF0]" />
            <span>OR</span>
            <span className="h-px flex-1 bg-[#E6EAF0]" />
          </div>

          <button
            type="button"
            onClick={() =>
              setNotice(
                "Microsoft sign-in will be enabled after the organization identity provider is configured.",
              )
            }
            className="flex h-[49px] w-full items-center justify-center gap-3 rounded-[9px] border border-[#DCE2EA] bg-white text-[13px] font-semibold text-[#26354A] transition hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315F9F]"
          >
            <MicrosoftMark />
            Continue with Microsoft
          </button>

          <div className="mt-8 flex items-center justify-center gap-2 text-center text-[12px] text-[#8792A2]">
            <ShieldCheck size={15} className="shrink-0 text-[#5475A6]" />
            <span>Protected access · Authorized team members only</span>
          </div>
        </div>
      </section>
    </main>
  );
}
