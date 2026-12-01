"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail, Phone, ShoppingBag } from "lucide-react";
import { ApiError, apiRequest, setAuthTokens } from "@/lib/api/client";
import SocialAuthButtons from "@/components/SocialAuthButtons";

type LoginMethod = "email" | "phone";
type LoginResponse = {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; firstName: string; lastName: string; emailVerified: boolean };
};

export default function LoginPage() {
  const router = useRouter();
  const [method, setMethod] = useState<LoginMethod>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [verificationNotice, setVerificationNotice] = useState("");
  const [resendingVerification, setResendingVerification] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleResendVerification() {
    if (!email.trim() || resendingVerification) return;
    setResendingVerification(true);
    try {
      const result = await apiRequest<{message:string}>("/auth/verify-email/resend", {method:"POST",body:{email:email.trim()}});
      setVerificationNotice(result.message);
    } catch (cause) {
      setVerificationNotice(cause instanceof ApiError ? cause.message : "We could not resend the verification email.");
    } finally { setResendingVerification(false); }
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await apiRequest<LoginResponse>("/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      setAuthTokens({ accessToken: result.accessToken, refreshToken: result.refreshToken });
      router.replace("/account");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "We could not sign you in. Please try again.";
      setError(message);
      if (err instanceof ApiError && err.status === 403 && /verify your email address/i.test(message)) setVerificationNotice("Your account needs email verification before you can sign in.");
    } finally {
      setLoading(false);
    }
  }

  function requestDemoCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const digits = phone.replace(/\\D/g, "");
    if (digits.length < 10 || digits.length > 15) { setError("Enter a valid phone number, including your country code."); return; }
    setError("");
    setOtpRequested(true);
    setNotice("Phone sign-in is not connected yet. Please use email and password for now.");
  }

  function verifyDemoCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("Phone verification is not available yet. Please sign in using your email address.");
  }

  function selectMethod(next: LoginMethod) {
    setMethod(next);
    setError("");
    setNotice("");
    setOtpRequested(false);
    setOtp("");
  }

  return (
    <div className="customer-auth-page"><section className="customer-auth-card">
      <div className="customer-auth-card-heading customer-auth-card-heading--center">
        <div className="customer-auth-join">
          <ShoppingBag size={23} strokeWidth={2.2} aria-hidden="true" />
          <span>YOUR CLICKCLICKBUY ACCOUNT</span>
        </div>
      </div>
      <h1>Welcome back</h1>
      <p className="customer-auth-intro">Sign in to continue to your everyday finds.</p>
      <SocialAuthButtons />
      <div className="customer-auth-divider"><span>OR CONTINUE WITH</span></div>
      <div className="customer-auth-methods" role="tablist" aria-label="Sign-in method">
        <button type="button" role="tab" aria-selected={method === "email"} className={method === "email" ? "is-active" : ""} onClick={() => selectMethod("email")}><Mail size={15}/>Email</button>
        <button type="button" role="tab" aria-selected={method === "phone"} className={method === "phone" ? "is-active" : ""} onClick={() => selectMethod("phone")}><Phone size={15}/>Phone number</button>
      </div>
      {method === "email" ? (
        <form key="email-login" onSubmit={handleEmailSubmit} className="customer-auth-form customer-auth-panel-enter customer-login-form">
          <label htmlFor="login-email">Email address</label>
          <div className={`customer-auth-input customer-login-input ${error ? "has-error" : ""}`}>
            <Mail size={18}/><input id="login-email" type="email" autoComplete="email" required value={email} aria-invalid={Boolean(error)} onChange={e=>{setEmail(e.target.value);setError("");}} placeholder="you@example.com"/>
          </div>
          <div className="customer-login-password-heading">
            <label htmlFor="login-password">Password</label>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
          <div className={`customer-auth-input customer-login-input ${error ? "has-error" : ""}`}>
            <LockKeyhole size={18}/><input id="login-password" type={showPassword?"text":"password"} autoComplete="current-password" required value={password} aria-invalid={Boolean(error)} onChange={e=>{setPassword(e.target.value);setError("");}} placeholder="Enter your password"/>
            <button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button>
            {error && <span className="customer-auth-field-error customer-login-field-error" role="alert">{error}</span>}
          </div>
          <button className="customer-auth-submit" type="submit" disabled={loading}>{loading ? "Signing in…" : "Sign In"}</button>
        </form>
      ) : (
        <form key={otpRequested ? "phone-verify" : "phone-entry"} onSubmit={otpRequested ? verifyDemoCode : requestDemoCode} className="customer-auth-form customer-auth-panel-enter">
          {!otpRequested ? <>
            <label htmlFor="login-phone">Mobile phone number</label><div className="customer-auth-input"><Phone size={18}/><input id="login-phone" type="tel" inputMode="tel" autoComplete="tel" required value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+234 801 234 5678"/></div>
            <p className="customer-auth-field-hint">Phone sign-in is not available yet. Please use email and password.</p>
          </> : <>
            <button type="button" className="customer-auth-back" onClick={() => {setOtpRequested(false);setOtp("");setError("");}}><ArrowLeft size={14}/> Change phone number</button>
            <p className="customer-auth-otp-copy">Phone sign-in is not available yet.</p>
            <label htmlFor="login-otp">Verification code</label><input id="login-otp" className="customer-auth-otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value.replace(/\\D/g,"").slice(0,6))} placeholder="000000"/>
          </>}
          {error && <p className="customer-auth-error" role="alert">{error}</p>}
          <button className="customer-auth-submit" type="submit">Continue</button>
        </form>
      )}
      {notice && <p className="customer-auth-info customer-auth-panel-enter" role="status">{notice}</p>}
      {verificationNotice && <div className="customer-auth-info customer-auth-panel-enter" role="status"><p>{verificationNotice}</p>{verificationNotice.includes("needs email verification") && <button type="button" onClick={handleResendVerification} disabled={resendingVerification || !email.trim()}>{resendingVerification ? "Sending..." : "Resend verification email"}</button>}</div>}
      <p className="customer-auth-footnote">New to ClickClickBuy? <Link href="/register">Create an account</Link></p>
    </section></div>
  );
}
