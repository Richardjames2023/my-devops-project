"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck } from "lucide-react";

const resetPasswordSchema = z.object({
  token: z.string().min(32, "This reset link is missing or invalid. Request a new password reset email.").max(256, "This reset link is invalid. Request a new password reset email."),
  password: z.string().min(12, "Use at least 12 characters for your password.").max(128, "Password must be 128 characters or fewer."),
  confirm: z.string().min(1, "Please confirm your new password."),
}).superRefine((values, context) => {
  if (values.password !== values.confirm) context.addIssue({ code: "custom", path: ["confirm"], message: "Your passwords do not match." });
});
type ResetField = "password" | "confirm";
type ResetErrors = Partial<Record<ResetField, string>>;

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [token, setToken] = useState("");
  const [tokenReady, setTokenReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ResetErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    setToken(value);
    setTokenReady(true);
    if (value) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!resetComplete) return;
    const redirectTimer = window.setTimeout(() => router.replace("/login?passwordReset=success"), 1800);
    return () => window.clearTimeout(redirectTimer);
  }, [resetComplete, router]);

  function validateField(field: ResetField, values: { token: string; password: string; confirm: string }) {
    const parsed = resetPasswordSchema.safeParse(values);
    const issue = parsed.success ? undefined : parsed.error.issues.find((item) => item.path[0] === field);
    setFieldErrors((current) => ({ ...current, [field]: issue?.message }));
  }

  function updateField(field: ResetField, value: string) {
    const values = { token, password: field === "password" ? value : password, confirm: field === "confirm" ? value : confirm };
    if (field === "password") setPassword(value); else setConfirm(value);
    setError("");
    if (submitted) {
      const parsed = resetPasswordSchema.safeParse(values);
      const issue = parsed.success ? undefined : parsed.error.issues.find((item) => item.path[0] === field);
      setFieldErrors((current) => ({ ...current, [field]: issue?.message }));
    } else setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setSubmitted(true);
    setError("");
    const result = resetPasswordSchema.safeParse({ token, password, confirm });
    if (!result.success) {
      const nextErrors: ResetErrors = {};
      for (const issue of result.error.issues) {
        if (issue.path[0] === "password" || issue.path[0] === "confirm") {
          const field = issue.path[0] as ResetField;
          if (!nextErrors[field]) nextErrors[field] = issue.message;
        } else if (issue.path[0] === "token") setError(issue.message);
      }
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    setError("");
    try {
      const baseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\/$/, "");
      const response = await fetch(baseUrl + "/api/v1/staff-auth/reset-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: result.data.token, newPassword: result.data.password }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) {
        if ([400, 401, 404, 410].includes(response.status)) throw new Error("RESET_LINK_INVALID");
        if (response.status === 429) throw new Error("RESET_RATE_LIMITED");
        throw new Error("RESET_FAILED");
      }
      setResetComplete(true);
      setPassword("");
      setConfirm("");
      setToken("");
      setFieldErrors({});
      setSubmitted(false);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "";
      if (reason === "RESET_LINK_INVALID") {
        setError("This reset link is invalid or has expired. Request a new password reset email to continue.");
      } else if (reason === "RESET_RATE_LIMITED") {
        setError("Too many reset attempts. Please wait a few minutes before trying again.");
      } else if (reason === "RESET_FAILED") {
        setError("We couldn’t update your password right now. Please try again.");
      } else {
        setError("We couldn’t reach the server. Check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      className="staff-auth-shell staff-auth-reset-shell"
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
        className="staff-auth-form-panel staff-auth-reset-form"
        aria-labelledby="staff-reset-title"
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          minWidth: 0,
          justifyContent: "center",
          alignItems: "center",
          animation: "staff-auth-reset-enter 650ms cubic-bezier(.22,1,.36,1) both",
        }}
      >
        <div className="staff-auth-card staff-auth-reset-card">
          <Link href="/login" className="staff-auth-reset-back">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to sign in
          </Link>

          <div className="staff-auth-reset-heading">
            <div className="staff-auth-reset-icon" aria-hidden="true">
              <LockKeyhole size={21} />
            </div>
            <h1 id="staff-reset-title">Create a new password</h1>
          </div>
          {resetComplete ? (
            <div className="staff-auth-reset-result" role="status" aria-live="polite">
              <div className="staff-auth-reset-result-icon"><CheckCircle2 size={25} aria-hidden="true" /></div>
              <h2>Password updated</h2>
              <p>Your staff password has been changed successfully.</p>
              <p className="staff-auth-reset-redirect">Taking you to sign in…</p>
              <Link href="/login?passwordReset=success" className="staff-auth-reset-login-link">Continue to sign in</Link>
            </div>
          ) : (
            <>
          <p className="staff-auth-reset-intro">
            {tokenReady && !token
              ? "This reset link is missing or invalid. Request a new password reset email."
              : "Choose a new password to secure your staff account."}
          </p>

          <form onSubmit={handleSubmit} noValidate className="staff-auth-form staff-auth-reset-fields" aria-busy={loading}>
            <div className="staff-auth-field">
              <label htmlFor="new-password">New password</label>
              <div className="staff-auth-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  id="new-password"
                  type={passwordVisible ? "text" : "password"}
                  minLength={12}
                  required
                  autoComplete="new-password"
                  value={password}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? "reset-password-error" : undefined}
                  onBlur={() => { if (submitted) validateField("password", { token, password, confirm }); }}
                  onChange={(event) => updateField("password", event.target.value)}
                  placeholder="At least 12 characters"
                />
                <button
                  type="button"
                  className="staff-auth-password-toggle"
                  onClick={() => setPasswordVisible((value) => !value)}
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  aria-pressed={passwordVisible}
                >
                  {passwordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {fieldErrors.password && <p className="staff-auth-reset-field-error" id="reset-password-error" role="alert">{fieldErrors.password}</p>}
            </div>

            <div className="staff-auth-field">
              <label htmlFor="confirm-password">Confirm password</label>
              <div className="staff-auth-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  id="confirm-password"
                  type={confirmVisible ? "text" : "password"}
                  minLength={12}
                  required
                  autoComplete="new-password"
                  value={confirm}
                  aria-invalid={Boolean(fieldErrors.confirm)}
                  aria-describedby={fieldErrors.confirm ? "reset-confirm-error" : undefined}
                  onBlur={() => { if (submitted) validateField("confirm", { token, password, confirm }); }}
                  onChange={(event) => updateField("confirm", event.target.value)}
                  placeholder="Enter your password again"
                />
                <button
                  type="button"
                  className="staff-auth-password-toggle"
                  onClick={() => setConfirmVisible((value) => !value)}
                  aria-label={confirmVisible ? "Hide password" : "Show password"}
                  aria-pressed={confirmVisible}
                >
                  {confirmVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {fieldErrors.confirm && <p className="staff-auth-reset-field-error" id="reset-confirm-error" role="alert">{fieldErrors.confirm}</p>}
            </div>

            <button
              className="staff-auth-submit staff-auth-reset-submit"
              disabled={!token || !tokenReady || loading}
              type="submit"
            >
              {loading ? (
                <>
                  <LoaderCircle size={17} className="staff-auth-reset-spinner" aria-hidden="true" />
                  Saving password…
                </>
              ) : "Save new password"}
            </button>

            {notice && (
              <p role="status" className="staff-auth-feedback staff-auth-feedback--notice">{notice}</p>
            )}
            {error && (
              <p role="alert" className="staff-auth-feedback staff-auth-feedback--error">{error}</p>
            )}
          </form>
            </>
          )}

          <div className="staff-auth-security">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Protected access · Authorized team members only</span>
          </div>
        </div>
      </section>

      <section
        className="staff-auth-brand-panel staff-auth-reset-brand"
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
          animation: "staff-auth-reset-enter 750ms cubic-bezier(.22,1,.36,1) 90ms both",
        }}
      >
        <div className="staff-auth-reset-brand-content">
          <img src="/logo-primary.svg" alt="ClickClickBuy" width="112" height="112" />
          <span className="staff-auth-reset-divider" aria-hidden="true" />
          <div>
            <p className="staff-auth-brand-headline">
              One connected team. <span>Every operation.</span>
            </p>
            <p className="staff-auth-brand-support">Orders, inventory and customer experience.</p>
            <p className="staff-auth-brand-tagline">All moving together in one workspace.</p>
          </div>
        </div>
      </section>

      <footer className="staff-auth-copyright">
        © 2026 ClickClickBuy. All rights reserved.
      </footer>

      <style jsx>{`
        @keyframes staff-auth-reset-enter {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .staff-auth-reset-card {
          width: 450px;
          max-width: 100%;
          padding: 32px;
          border: 1px solid rgba(255,255,255,.8);
          border-radius: 9px;
          background: #fff;
          box-shadow: 0 18px 48px rgba(12,5,42,.2);
        }
        .staff-auth-reset-back {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 25px;
          color: #1769c2;
          font-size: 13px;
          font-weight: 650;
          text-decoration: none;
          transition: color 180ms ease, transform 180ms ease;
        }
        .staff-auth-reset-back:hover { color: #0d4d9c; transform: translateX(-2px); }
        .staff-auth-reset-heading {
          display: flex;
          align-items: center;
          gap: 13px;
          margin-bottom: 11px;
        }
        .staff-auth-reset-icon {
          display: grid;
          width: 40px;
          height: 40px;
          flex: 0 0 40px;
          place-items: center;
          border-radius: 10px;
          color: #f0782c;
          background: #fff1e8;
        }
        .staff-auth-reset-heading h1 {
          margin: 0;
          color: #102b50;
          font-size: 23px;
          font-weight: 800;
          letter-spacing: -.04em;
          line-height: 1.2;
        }
        .staff-auth-reset-intro {
          margin: 0 0 20px;
          color: #718096;
          font-size: 12px;
          line-height: 1.55;
        }
        .staff-auth-reset-fields { gap: 15px; }
        .staff-auth-reset-fields .staff-auth-field { gap: 7px; }
        .staff-auth-reset-fields .staff-auth-input { min-height: 52px; }
        .staff-auth-reset-fields .staff-auth-submit {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          min-height: 52px;
          margin-top: 2px;
          color: #fff;
          background: #f0782c;
          transition: background 180ms ease, transform 180ms ease, box-shadow 180ms ease, opacity 180ms ease;
        }
        .staff-auth-reset-fields .staff-auth-submit:hover:not(:disabled) {
          background: #df6820;
          transform: translateY(-1px);
          box-shadow: 0 5px 14px rgba(236,112,46,.2);
        }
        .staff-auth-reset-fields .staff-auth-submit:disabled {
          cursor: not-allowed;
          opacity: .65;
          transform: none;
          box-shadow: none;
        }
        .staff-auth-reset-spinner { animation: staff-auth-reset-spin 900ms linear infinite; }
        @keyframes staff-auth-reset-spin { to { transform: rotate(360deg); } }
        .staff-auth-reset-field-error { margin: 1px 0 0; color: #c2410c; font-size: 12px; line-height: 1.4; }
        .staff-auth-reset-result { padding: 12px 0 4px; text-align: center; }
        .staff-auth-reset-result-icon { display: grid; width: 54px; height: 54px; margin: 0 auto 15px; place-items: center; border-radius: 50%; color: #16845b; background: #e8f7ef; }
        .staff-auth-reset-result h2 { margin: 0; color: #102b50; font-size: 21px; font-weight: 750; letter-spacing: -.025em; }
        .staff-auth-reset-result > p { margin: 9px 0 0; color: #64748b; font-size: 13px; line-height: 1.55; }
        .staff-auth-reset-result .staff-auth-reset-redirect { margin-top: 15px; color: #718096; font-size: 12px; }
        .staff-auth-reset-login-link { display: inline-flex; justify-content: center; margin-top: 17px; color: #1769c2; font-size: 13px; font-weight: 700; text-decoration: none; }
        .staff-auth-reset-login-link:hover { color: #0d4d9c; text-decoration: underline; }
        .staff-auth-reset-fields input[aria-invalid="true"] { border-color: #d65b55; }
        .staff-auth-reset-fields input[aria-invalid="true"]:focus { box-shadow: 0 0 0 3px rgba(214,91,85,.1); }
        .staff-auth-reset-brand-content {
          display: flex;
          align-items: center;
          gap: 24px;
        }
        .staff-auth-reset-brand-content img {
          display: block;
          width: 112px;
          height: 112px;
          flex: 0 0 112px;
          object-fit: contain;
        }
        .staff-auth-reset-divider {
          display: block;
          width: 1px;
          height: 82px;
          flex: 0 0 1px;
          background: rgba(255,255,255,.42);
        }
        .staff-auth-reset-brand-content > div { min-width: 0; }
        .staff-auth-reset-brand-content .staff-auth-brand-headline {
          margin: 0;
          color: #fff;
          font-size: 20px;
          font-weight: 650;
          line-height: 1.3;
          letter-spacing: -.025em;
          white-space: nowrap;
        }
        .staff-auth-reset-brand-content .staff-auth-brand-headline span,
        .staff-auth-reset-brand-content .staff-auth-brand-tagline { color: #f0782c; }
        .staff-auth-reset-brand-content .staff-auth-brand-support {
          margin: 9px 0 0;
          color: #fff;
          font-size: 14px;
          line-height: 1.5;
        }
        .staff-auth-reset-brand-content .staff-auth-brand-tagline {
          margin: 5px 0 0;
          font-size: 13px;
          line-height: 1.45;
        }
        @media (max-width: 900px) {
          .staff-auth-reset-shell { grid-template-columns: minmax(0, 450px) !important; row-gap: 34px; }
          .staff-auth-reset-form { order: 1; }
          .staff-auth-reset-brand { order: 2; }
          .staff-auth-reset-brand-content { justify-content: center; }
        }
        @media (max-width: 480px) {
          .staff-auth-reset-card { padding: 27px 22px; }
          .staff-auth-reset-heading { gap: 10px; }
          .staff-auth-reset-heading h1 { font-size: 20px; }
          .staff-auth-reset-icon { width: 36px; height: 36px; flex-basis: 36px; }
          .staff-auth-reset-brand-content { gap: 12px; }
          .staff-auth-reset-brand-content img { width: 76px; height: 76px; flex-basis: 76px; }
          .staff-auth-reset-divider { height: 64px; }
          .staff-auth-reset-brand-content .staff-auth-brand-headline { font-size: 14px; white-space: normal; }
          .staff-auth-reset-brand-content .staff-auth-brand-support { font-size: 11px; }
          .staff-auth-reset-brand-content .staff-auth-brand-tagline { font-size: 10px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .staff-auth-reset-form, .staff-auth-reset-brand { animation: none !important; }
          .staff-auth-reset-spinner { animation-duration: 1800ms; }
          .staff-auth-reset-back, .staff-auth-reset-fields .staff-auth-submit { transition: none !important; }
        }
      `}</style>
    </main>
  );
}
