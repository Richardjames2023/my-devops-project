"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, LoaderCircle, Mail, ShieldCheck } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setLoading(true);
    setError("");
    setSubmitted(false);

    try {
      const baseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\/$/, "");
      const response = await fetch(baseUrl + "/api/v1/staff-auth/forgot-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) {
        throw new Error(payload.message || "Unable to submit your request. Please try again.");
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit your request. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      className="staff-auth-shell"
      style={{
        position: "relative",
        isolation: "isolate",
        display: "grid",
        minHeight: "100dvh",
        gridTemplateColumns: "450px 560px",
        columnGap: "52px",
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
        padding: "48px 32px 64px",
        color: "#fff",
        background: "linear-gradient(112deg, #26084f 0%, #351078 38%, #283f9b 100%)",
      }}
    >
      <div
        className="staff-auth-backdrop"
        aria-hidden="true"
        style={{
          position: "absolute",
          zIndex: -1,
          inset: 0,
          overflow: "hidden",
          pointerEvents: "none",
          background: "radial-gradient(ellipse at 25% 35%, rgba(104,20,178,.48), transparent 48%), radial-gradient(ellipse at 82% 18%, rgba(42,104,205,.34), transparent 42%), linear-gradient(130deg, rgba(20,4,48,.22), transparent 60%)",
        }}
      >
        <span className="staff-auth-glow staff-auth-glow--violet" />
        <span className="staff-auth-glow staff-auth-glow--blue" />
      </div>

      <section
        className="staff-auth-form-panel staff-auth-recovery-form"
        aria-labelledby="staff-recovery-title"
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          minWidth: 0,
          justifyContent: "center",
          alignItems: "center",
          animation: "staff-auth-recovery-enter 650ms cubic-bezier(.22,1,.36,1) both",
        }}
      >
        <div
          className="staff-auth-card"
          style={{
            width: "450px",
            maxWidth: "100%",
            padding: "34px 32px",
            border: "1px solid rgba(255,255,255,.8)",
            borderRadius: 9,
            background: "#fff",
            boxShadow: "0 18px 48px rgba(12,5,42,.2)",
          }}
        >
          <Link
            href="/login"
            className="staff-auth-recovery-back"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 28,
              color: "#1769c2",
              fontSize: 13,
              fontWeight: 650,
              textDecoration: "none",
              transition: "color 180ms ease, transform 180ms ease",
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to sign in
          </Link>

          <div className="staff-auth-recovery-heading">
            <div className="staff-auth-recovery-icon" aria-hidden="true">
              <Mail size={21} />
            </div>
            <h1 id="staff-recovery-title" className="staff-auth-recovery-title">
              Reset your password
            </h1>
          </div>
          <p className="staff-auth-recovery-intro">
            Enter the work email address associated with your ClickClickBuy staff account. We’ll guide you through the next step.
          </p>

          <form onSubmit={handleSubmit} className="staff-auth-form staff-auth-recovery-fields" aria-busy={loading}>
            <div className="staff-auth-field">
              <label htmlFor="reset-email">Work email</label>
              <div className="staff-auth-input">
                <Mail size={18} aria-hidden="true" />
                <input
                  id="reset-email"
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError("");
                    setSubmitted(false);
                  }}
                  placeholder="you@clickclickbuy.com"
                />
              </div>
            </div>

            <button className="staff-auth-submit" type="submit" disabled={loading || !email.trim()}>
              {loading ? (
                <>
                  <LoaderCircle size={17} className="staff-auth-recovery-spinner" aria-hidden="true" />
                  Sending instructions…
                </>
              ) : (
                "Continue"
              )}
            </button>

            {submitted && (
              <p role="status" className="staff-auth-feedback staff-auth-feedback--notice">
                If an eligible staff account exists for this email, password reset instructions will be sent.
              </p>
            )}
            {error && (
              <p role="alert" className="staff-auth-feedback staff-auth-feedback--error">
                {error}
              </p>
            )}
          </form>

          <div className="staff-auth-security">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Protected access · Authorized team members only</span>
          </div>
        </div>
      </section>

      <section
        className="staff-auth-brand-panel staff-auth-recovery-brand"
        aria-label="ClickClickBuy operations"
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          minWidth: 0,
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "stretch",
          padding: 0,
          textAlign: "left",
          animation: "staff-auth-recovery-enter 750ms cubic-bezier(.22,1,.36,1) 90ms both",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <img
            src="/logo-primary.svg"
            alt="ClickClickBuy"
            width="112"
            height="112"
            style={{ display: "block", width: 112, height: 112, flex: "0 0 112px", objectFit: "contain" }}
          />
          <span aria-hidden="true" style={{ display: "block", width: 1, height: 82, flex: "0 0 1px", background: "rgba(255,255,255,.42)" }} />
          <div style={{ minWidth: 0 }}>
            <p className="staff-auth-brand-headline" style={{ margin: 0, color: "#fff", fontSize: 20, fontWeight: 650, lineHeight: 1.3, letterSpacing: "-.025em", whiteSpace: "nowrap" }}>
              One connected team. <span style={{ color: "#f0782c" }}>Every operation.</span>
            </p>
            <p className="staff-auth-brand-support" style={{ margin: "9px 0 0", color: "#fff", fontSize: 14, lineHeight: 1.5 }}>
              Orders, inventory and customer experience.
            </p>
            <p className="staff-auth-brand-tagline" style={{ margin: "5px 0 0", color: "#f0782c", fontSize: 13, lineHeight: 1.45 }}>
              All moving together in one workspace.
            </p>
          </div>
        </div>
      </section>

      <footer className="staff-auth-copyright">
        © 2026 ClickClickBuy. All rights reserved.
      </footer>

      <style jsx>{`
        @keyframes staff-auth-recovery-enter {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .staff-auth-recovery-icon {
          display: grid;
          width: 40px;
          height: 40px;
          flex: 0 0 40px;
          place-items: center;
          border-radius: 10px;
          color: #f0782c;
          background: #fff1e8;
        }
        .staff-auth-recovery-heading {
          display: flex;
          align-items: center;
          gap: 13px;
          margin: 0 0 13px;
        }
        .staff-auth-recovery-title {
          margin: 0;
          color: #102b50;
          font-size: 23px;
          font-weight: 800;
          letter-spacing: -.04em;
          line-height: 1.2;
        }
        .staff-auth-recovery-intro {
          margin: 0 0 20px;
          color: #718096;
          font-size: 12px;
          line-height: 1.55;
        }
        .staff-auth-recovery-fields { gap: 13px; }
        .staff-auth-recovery-fields .staff-auth-submit {
          display: inline-flex;
          color: #fff;
          background: #f0782c;
          align-items: center;
          justify-content: center;
          gap: 9px;
          margin-top: 5px;
          transition: background 180ms ease, transform 180ms ease, box-shadow 180ms ease, opacity 180ms ease;
        }
        .staff-auth-recovery-fields .staff-auth-submit:hover:not(:disabled) {
          background: #df6820;
          transform: translateY(-1px);
          box-shadow: 0 5px 14px rgba(236,112,46,.2);
        }
        .staff-auth-recovery-fields .staff-auth-submit:disabled {
          cursor: not-allowed;
          opacity: .72;
          transform: none;
          box-shadow: none;
        }
        .staff-auth-recovery-spinner { animation: staff-auth-spin 900ms linear infinite; }
        @keyframes staff-auth-spin { to { transform: rotate(360deg); } }
        .staff-auth-recovery-back:hover { color: #0d4d9c !important; transform: translateX(-2px); }
        @media (max-width: 480px) {
          .staff-auth-recovery-heading { gap: 10px; }
          .staff-auth-recovery-title { font-size: 20px; }
          .staff-auth-recovery-icon { width: 36px; height: 36px; flex-basis: 36px; }
        }
        @media (max-width: 760px) {
          .staff-auth-recovery-form { order: 1; }
          .staff-auth-recovery-brand { order: 2; }
          .staff-auth-recovery-brand > div:first-child { justify-content: center; }
        }
        @media (prefers-reduced-motion: reduce) {
          .staff-auth-recovery-form, .staff-auth-recovery-brand { animation: none !important; }
          .staff-auth-recovery-spinner { animation-duration: 1800ms; }
          .staff-auth-recovery-back, .staff-auth-recovery-fields .staff-auth-submit { transition: none !important; }
        }
      `}</style>
    </main>
  );
}
