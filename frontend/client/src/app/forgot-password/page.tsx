"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Mail, ShoppingBag } from "lucide-react";
import { ApiError, apiRequest } from "@/lib/api/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await apiRequest<{ message: string }>("/auth/forgot-password", {
        method: "POST",
        body: { email: email.trim() },
      });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "We couldn't process your request. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="customer-auth-page">
      <section className="customer-auth-card customer-recovery-card">
        <div className="customer-auth-card-heading customer-auth-card-heading--center">
          <div className="customer-auth-join"><ShoppingBag size={23}/><span>ACCOUNT RECOVERY</span></div>
        </div>
        {submitted ? (
          <div className="customer-recovery-success" role="status">
            <span className="customer-recovery-success__icon"><CheckCircle2 size={34}/></span>
            <h1>Check your email</h1>
            <p>If an eligible ClickClickBuy account exists for <strong>{email}</strong>, password reset instructions will be sent.</p>
            <p className="customer-recovery-muted">For security, we show the same confirmation whether or not the account is eligible. Check your inbox and spam folder.</p>
            <Link className="customer-auth-submit customer-recovery-link" href="/login">Back to Sign In</Link>
          </div>
        ) : (
          <>
            <h1>Forgot your password?</h1>
            <p className="customer-auth-intro">Enter the email address associated with your account and we&apos;ll send password reset instructions.</p>
            <form onSubmit={handleSubmit} className="customer-auth-form customer-auth-panel-enter customer-recovery-form">
              <label htmlFor="recovery-email">Email address</label>
              <div className={`customer-auth-input customer-login-input ${error ? "has-error" : ""}`}>
                <Mail size={18}/>
                <input id="recovery-email" type="email" autoComplete="email" required value={email} aria-invalid={Boolean(error)} onChange={event=>{setEmail(event.target.value);setError("");}} placeholder="you@example.com"/>
                {error && <span className="customer-auth-field-error customer-login-field-error" role="alert">{error}</span>}
              </div>
              <button className="customer-auth-submit" type="submit" disabled={loading}>{loading ? "Sending…" : "Send reset instructions"}</button>
            </form>
          </>
        )}
        <p className="customer-auth-footnote"><Link href="/login"><ArrowLeft size={13}/> Back to Sign In</Link></p>
      </section>
    </div>
  );
}
