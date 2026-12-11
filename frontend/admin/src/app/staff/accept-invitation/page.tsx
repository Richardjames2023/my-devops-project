"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { z } from "zod";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";

const configuredApiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";
const API_BASE = configuredApiBase.endsWith("/") ? configuredApiBase.slice(0, -1) : configuredApiBase;

const invitationFormSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100, "First name must be 100 characters or fewer."),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100, "Last name must be 100 characters or fewer."),
  password: z.string().min(12, "Use at least 12 characters for your password.").max(128, "Password must be 128 characters or fewer."),
  confirmPassword: z.string().min(1, "Confirm your password."),
}).superRefine((values, context) => {
  if (values.password !== values.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match." });
  }
});
type InvitationFormValues = z.infer<typeof invitationFormSchema>;
type InvitationField = keyof InvitationFormValues;
type InvitationErrors = Partial<Record<InvitationField, string>>;
type ApiError = { message?: string };
type InvitationContext = {
  email: string;
  expiresAt: string;
  roles: string[];
  invitedBy: string;
};

async function readError(response: Response, fallback: string): Promise<string> {
  const payload = await response.json().catch(() => ({})) as ApiError;
  return payload.message || fallback;
}

export default function AcceptStaffInvitationPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [invitation, setInvitation] = useState<InvitationContext | null>(null);
  const [checkingInvitation, setCheckingInvitation] = useState(true);
  const [invitationLinkReady, setInvitationLinkReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [invitationReady, setInvitationReady] = useState(false);
  const [complete, setComplete] = useState(false);
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState<InvitationErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const invitationToken = useRef<string | null>(null);

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    // Remove the one-time invitation token from the address bar immediately.
    // Do not exchange it here: email security scanners may automatically open links.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);

    if (!token) {
      setNotice("This invitation link is missing or invalid. Ask your administrator to send a new invitation.");
      setCheckingInvitation(false);
      return;
    }

    // Keep the bearer token in component memory only until the invitee explicitly
    // chooses to continue. It is never written to browser storage or the URL.
    invitationToken.current = token;
    setInvitationLinkReady(true);
    setCheckingInvitation(false);
  }, []);

  async function handleContinue() {
    const token = invitationToken.current;
    if (!token || checkingInvitation || invitationReady) return;

    setCheckingInvitation(true);
    setNotice("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/staff-auth/invitation/exchange`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "This invitation link is invalid or has expired. Ask your administrator to resend it."));
      }
      const payload = await response.json() as { invitation?: InvitationContext };
      if (!payload.invitation?.email || !Array.isArray(payload.invitation.roles)) {
        throw new Error("We couldn't load the invitation details. Ask your administrator to send a new invitation.");
      }
      setInvitation(payload.invitation);
      setInvitationReady(true);
      setInvitationLinkReady(false);
      invitationToken.current = null;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to verify this invitation. Please try again.");
    } finally {
      setCheckingInvitation(false);
    }
  }

  function validateField(field: InvitationField, values: InvitationFormValues) {
    const result = invitationFormSchema.safeParse(values);
    const issue = result.success ? undefined : result.error.issues.find((item) => item.path[0] === field);
    setErrors((current) => ({ ...current, [field]: issue?.message }));
  }

  function updateField(field: InvitationField, value: string) {
    const nextValues = { firstName, lastName, password, confirmPassword, [field]: value };
    if (field === "firstName") setFirstName(value);
    if (field === "lastName") setLastName(value);
    if (field === "password") setPassword(value);
    if (field === "confirmPassword") setConfirmPassword(value);
    setNotice("");
    if (submitted) {
      const result = invitationFormSchema.safeParse(nextValues);
      const issue = result.success ? undefined : result.error.issues.find((item) => item.path[0] === field);
      setErrors((current) => ({ ...current, [field]: issue?.message }));
    } else {
      setErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  function fieldError(field: InvitationField) {
    return errors[field] ? <p className="staff-invitation-field-error" id={"invite-" + field + "-error"} role="alert">{errors[field]}</p> : null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !invitationReady) return;
    setSubmitted(true);
    setNotice("");
    const result = invitationFormSchema.safeParse({ firstName, lastName, password, confirmPassword });
    if (!result.success) {
      const nextErrors: InvitationErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as InvitationField;
        if (!nextErrors[field]) nextErrors[field] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const response = await fetch(`${API_BASE}/api/v1/staff-auth/accept-invitation`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName: result.data.firstName, lastName: result.data.lastName, password: result.data.password }),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "We couldn't activate your account. Your invitation may have expired. Please request a new invitation."));
      }
      setComplete(true);
      setFirstName("");
      setLastName("");
      setPassword("");
      setConfirmPassword("");
      setErrors({});
      setSubmitted(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to activate your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      className="staff-auth-shell staff-invitation-shell"
      style={{
        position: "relative",
        isolation: "isolate",
        display: "grid",
        minHeight: "100dvh",
        gridTemplateColumns: "560px 450px",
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
        className="staff-auth-brand-panel staff-invitation-brand"
        aria-label="ClickClickBuy operations"
      >
        <div className="staff-invitation-brand-content">
          <img src="/logo-primary.svg" alt="ClickClickBuy" width="112" height="112" />
          <span className="staff-invitation-divider" aria-hidden="true" />
          <div>
            <p className="staff-auth-brand-headline">
              One connected team. <span>Every operation.</span>
            </p>
            <p className="staff-auth-brand-support">Orders, inventory and customer experience.</p>
            <p className="staff-auth-brand-tagline">All moving together in one workspace.</p>
          </div>
        </div>
      </section>

      <section className="staff-auth-form-panel staff-invitation-form">
        <div className="staff-auth-card staff-invitation-card" aria-labelledby="staff-invitation-title">
          {complete ? (
            <div className="staff-invitation-result" role="status">
              <div className="staff-invitation-icon staff-invitation-success-icon" aria-hidden="true">
                <CheckCircle2 size={22} />
              </div>
              <h1 id="staff-invitation-title">Your account is ready</h1>
              <p className="staff-invitation-intro">
                Your ClickClickBuy staff account has been activated. You can now sign in with your work email and new password.
              </p>
              <Link href="/login" className="staff-auth-submit staff-invitation-submit staff-invitation-login-link">
                Continue to sign in
              </Link>
            </div>
          ) : (
            <>
              <Link href="/login" className="staff-invitation-back">
                <ArrowLeft size={16} aria-hidden="true" />
                Back to sign in
              </Link>

              <div className="staff-invitation-heading">
                <div className="staff-invitation-icon" aria-hidden="true">
                  <UserRound size={21} />
                </div>
                <h1 id="staff-invitation-title">Set up your work account</h1>
              </div>
              <p className="staff-invitation-intro">
                Complete your ClickClickBuy staff account to get started.
              </p>

              {checkingInvitation ? (
                <div className="staff-invitation-loading" role="status">
                  <LoaderCircle size={19} className="staff-invitation-spinner" aria-hidden="true" />
                  Verifying your invitation…
                </div>
              ) : invitationLinkReady && !invitationReady ? (
                <div className="staff-invitation-result" aria-labelledby="staff-invitation-title">
                  <div className="staff-invitation-icon" aria-hidden="true">
                    <ShieldCheck size={22} />
                  </div>
                  <h2 className="staff-invitation-verification-title">Your invitation is ready</h2>
                  <p className="staff-invitation-intro">
                    Continue to verify your invitation and view the role assigned to you. This step will securely activate your invitation session.
                  </p>
                  <button
                    className="staff-auth-submit staff-invitation-submit"
                    type="button"
                    onClick={() => void handleContinue()}
                    disabled={checkingInvitation}
                  >
                    {checkingInvitation ? (
                      <>
                        <LoaderCircle size={17} className="staff-invitation-spinner" aria-hidden="true" />
                        Verifying invitation…
                      </>
                    ) : (
                      "Continue"
                    )}
                  </button>
                  {notice && (
                    <p role="alert" className="staff-auth-feedback staff-auth-feedback--error">
                      {notice}
                    </p>
                  )}
                </div>
              ) : invitationReady ? (
                <form onSubmit={handleSubmit} noValidate className="staff-auth-form staff-invitation-fields" aria-busy={submitting}>
                  {invitation && (
                    <>
                      <div className="staff-invitation-context">
                        <span className="staff-invitation-context-label">YOU&apos;VE BEEN INVITED TO JOIN</span>
                        <strong>ClickClickBuy Operations</strong>
                        <span>Invited by {invitation.invitedBy}</span>
                        <div className="staff-invitation-role-list">
                          {invitation.roles.map((role) => <span key={role}>{role.replace(/_/g, " ")}</span>)}
                        </div>
                      </div>
                      <div className="staff-auth-field">
                        <label htmlFor="invite-email">Work email</label>
                        <input id="invite-email" type="email" value={invitation.email} readOnly aria-readonly="true" />
                        <p className="staff-invitation-hint">The email address associated with your invitation.</p>
                      </div>
                    </>
                  )}
                  <div className="staff-invitation-name-grid">
                    <div className="staff-auth-field">
                      <label htmlFor="first-name">First name</label>
                      <input
                        id="first-name"
                        autoComplete="given-name"
                        maxLength={100}
                        required
                        value={firstName}
                        aria-invalid={Boolean(errors.firstName)}
                        aria-describedby={errors.firstName ? "invite-firstName-error" : undefined}
                        onBlur={() => { if (submitted) validateField("firstName", { firstName, lastName, password, confirmPassword }); }}
                        onChange={(event) => updateField("firstName", event.target.value)}
                        placeholder="First name"
                        disabled={submitting}
                      />
                      {fieldError("firstName")}
                    </div>
                    <div className="staff-auth-field">
                      <label htmlFor="last-name">Last name</label>
                      <input
                        id="last-name"
                        autoComplete="family-name"
                        maxLength={100}
                        required
                        value={lastName}
                        aria-invalid={Boolean(errors.lastName)}
                        aria-describedby={errors.lastName ? "invite-lastName-error" : undefined}
                        onBlur={() => { if (submitted) validateField("lastName", { firstName, lastName, password, confirmPassword }); }}
                        onChange={(event) => updateField("lastName", event.target.value)}
                        placeholder="Last name"
                        disabled={submitting}
                      />
                      {fieldError("lastName")}
                    </div>
                  </div>

                  <div className="staff-auth-field">
                    <label htmlFor="invite-password">Create password</label>
                    <div className="staff-auth-input">
                      <LockKeyhole size={18} aria-hidden="true" />
                      <input
                        id="invite-password"
                        type={visible ? "text" : "password"}
                        minLength={12}
                        maxLength={128}
                        autoComplete="new-password"
                        required
                        value={password}
                        aria-invalid={Boolean(errors.password)}
                        aria-describedby={errors.password ? "invite-password-error" : undefined}
                        onBlur={() => { if (submitted) validateField("password", { firstName, lastName, password, confirmPassword }); }}
                        onChange={(event) => updateField("password", event.target.value)}
                        placeholder="At least 12 characters"
                        disabled={submitting}
                      />
                      <button
                        type="button"
                        className="staff-auth-password-toggle"
                        onClick={() => setVisible((value) => !value)}
                        aria-label={visible ? "Hide password" : "Show password"}
                        aria-pressed={visible}
                        disabled={submitting}
                      >
                        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <p className="staff-invitation-hint">Use 12–128 characters.</p>
                    {fieldError("password")}
                  </div>

                  <div className="staff-auth-field">
                    <label htmlFor="invite-confirm-password">Confirm password</label>
                    <div className="staff-auth-input">
                      <LockKeyhole size={18} aria-hidden="true" />
                      <input
                        id="invite-confirm-password"
                        type={confirmVisible ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        aria-invalid={Boolean(errors.confirmPassword)}
                        aria-describedby={errors.confirmPassword ? "invite-confirmPassword-error" : undefined}
                        onBlur={() => { if (submitted) validateField("confirmPassword", { firstName, lastName, password, confirmPassword }); }}
                        onChange={(event) => updateField("confirmPassword", event.target.value)}
                        placeholder="Enter your password again"
                        disabled={submitting}
                      />
                      <button
                        type="button"
                        className="staff-auth-password-toggle"
                        onClick={() => setConfirmVisible((value) => !value)}
                        aria-label={confirmVisible ? "Hide confirm password" : "Show confirm password"}
                        aria-pressed={confirmVisible}
                        disabled={submitting}
                      >
                        {confirmVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {fieldError("confirmPassword")}
                  </div>

                  <div className="staff-invitation-security">
                    <ShieldCheck size={19} aria-hidden="true" />
                    <div>
                      <strong>Secure account activation</strong>
                      <span>Your access is determined by the role assigned by your administrator.</span>
                    </div>
                  </div>

                  <button
                    className="staff-auth-submit staff-invitation-submit"
                    type="submit"
                    disabled={submitting}
                  >
                    {submitting ? (
                      <>
                        <LoaderCircle size={17} className="staff-invitation-spinner" aria-hidden="true" />
                        Activating account…
                      </>
                    ) : (
                      "Activate staff account"
                    )}
                  </button>
                  {notice && (
                    <p role="alert" className="staff-auth-feedback staff-auth-feedback--error">
                      {notice}
                    </p>
                  )}
                </form>
              ) : (
                <p role="alert" className="staff-auth-feedback staff-auth-feedback--error">
                  {notice}
                </p>
              )}
            </>
          )}


        </div>
      </section>

      <footer className="staff-auth-copyright">
        © 2026 ClickClickBuy. All rights reserved.
      </footer>

      <style jsx>{`
        @keyframes staff-invitation-enter {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes staff-invitation-spin { to { transform: rotate(360deg); } }
        .staff-invitation-brand {
          animation: staff-invitation-enter 750ms cubic-bezier(.22,1,.36,1) both;
        }
        .staff-invitation-form {
          animation: staff-invitation-enter 650ms cubic-bezier(.22,1,.36,1) 90ms both;
        }
        .staff-invitation-brand-content {
          display: flex;
          align-items: center;
          gap: 24px;
        }
        .staff-invitation-brand-content img {
          display: block;
          width: 112px;
          height: 112px;
          flex: 0 0 112px;
          object-fit: contain;
        }
        .staff-invitation-divider {
          display: block;
          width: 1px;
          height: 82px;
          flex: 0 0 1px;
          background: rgba(255,255,255,.42);
        }
        .staff-invitation-brand-content > div { min-width: 0; }
        .staff-invitation-brand-content .staff-auth-brand-headline {
          margin: 0;
          color: #fff;
          font-size: 20px;
          font-weight: 650;
          line-height: 1.3;
          letter-spacing: -.025em;
          white-space: nowrap;
        }
        .staff-invitation-brand-content .staff-auth-brand-headline span,
        .staff-invitation-brand-content .staff-auth-brand-tagline { color: #f0782c; }
        .staff-invitation-brand-content .staff-auth-brand-support {
          margin: 9px 0 0;
          color: #fff;
          font-size: 14px;
          line-height: 1.5;
        }
        .staff-invitation-brand-content .staff-auth-brand-tagline {
          margin: 5px 0 0;
          font-size: 13px;
          line-height: 1.45;
        }
        .staff-invitation-card {
          width: 450px;
          max-width: 100%;
          padding: 30px 32px;
          border: 1px solid rgba(255,255,255,.8);
          border-radius: 9px;
          background: #fff;
          box-shadow: 0 18px 48px rgba(12,5,42,.2);
        }
        .staff-invitation-back {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 22px;
          color: #1769c2;
          font-size: 13px;
          font-weight: 650;
          text-decoration: none;
          transition: color 180ms ease, transform 180ms ease;
        }
        .staff-invitation-back:hover { color: #0d4d9c; transform: translateX(-2px); }
        .staff-invitation-heading {
          display: flex;
          align-items: center;
          gap: 13px;
          margin-bottom: 11px;
        }
        .staff-invitation-icon {
          display: grid;
          width: 40px;
          height: 40px;
          flex: 0 0 40px;
          place-items: center;
          border-radius: 10px;
          color: #f0782c;
          background: #fff1e8;
        }
        .staff-invitation-heading h1,
        .staff-invitation-result h1,
        .staff-invitation-verification-title {
          margin: 0;
          color: #102b50;
          font-size: 23px;
          font-weight: 800;
          letter-spacing: -.04em;
          line-height: 1.2;
        }
        .staff-invitation-result h1 {
          color: #102b50;
          font-size: 23px;
          font-weight: 800;
          letter-spacing: -.04em;
          line-height: 1.2;
        }
        .staff-invitation-intro {
          margin: 0 0 21px;
          color: #718096;
          font-size: 12px;
          line-height: 1.55;
        }
        .staff-invitation-fields { gap: 16px; }
        .staff-invitation-name-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }
        .staff-invitation-fields .staff-auth-field { gap: 7px; }
        .staff-invitation-fields input {
          box-sizing: border-box;
          width: 100%;
          min-width: 0;
          height: 48px;
          border: 1px solid #d5dbe4;
          border-radius: 10px;
          padding: 0 14px;
          color: #14233b;
          background: #fff;
          font-size: 13px;
          outline: none;
          transition: border-color 180ms ease, box-shadow 180ms ease;
        }
        .staff-invitation-fields input:focus {
          border-color: #315f9f;
          box-shadow: 0 0 0 3px rgba(49,95,159,.12);
        }
        .staff-invitation-fields .staff-auth-input {
          min-height: 50px;
          border-radius: 10px;
        }
        .staff-invitation-context {
          display: flex;
          flex-direction: column;
          gap: 7px;
          padding: 18px;
          border-radius: 12px;
          color: #fff;
          background: #102b50;
        }
        .staff-invitation-context-label {
          color: #cbd5e1;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: .08em;
        }
        .staff-invitation-context strong { font-size: 18px; line-height: 1.3; }
        .staff-invitation-context > span:not(.staff-invitation-context-label) { color: #cbd5e1; font-size: 12px; }
        .staff-invitation-role-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 3px; }
        .staff-invitation-role-list span {
          padding: 4px 8px;
          border-radius: 999px;
          color: #fff;
          background: rgba(255,255,255,.14);
          font-size: 10px;
          font-weight: 650;
        }
        .staff-invitation-fields input[readonly] {
          color: #526174;
          background: #f5f7fa;
          cursor: not-allowed;
        }
        .staff-invitation-security {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          padding: 14px;
          border-radius: 12px;
          color: #fff;
          background: #102b50;
        }
        .staff-invitation-security > svg { flex: 0 0 auto; color: #20c878; }
        .staff-invitation-security div { display: flex; flex-direction: column; gap: 5px; }
        .staff-invitation-security strong { font-size: 14px; }
        .staff-invitation-security span { color: #d5deeb; font-size: 11px; line-height: 1.45; }
        .staff-invitation-hint {
          margin: 1px 0 0;
          color: #718096;
          font-size: 11px;
        }
        .staff-invitation-field-error {
          margin: 1px 0 0;
          color: #c2413b;
          font-size: 11px;
          line-height: 1.4;
        }
        .staff-invitation-fields input[aria-invalid="true"] { border-color: #d65b55; }
        .staff-invitation-fields input[aria-invalid="true"]:focus { box-shadow: 0 0 0 3px rgba(214,91,85,.1); }
        .staff-invitation-fields .staff-auth-submit,
        .staff-invitation-login-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          min-height: 50px;
          margin-top: 1px;
          color: #fff;
          background: #f0782c;
          text-decoration: none;
          transition: background 180ms ease, transform 180ms ease, box-shadow 180ms ease, opacity 180ms ease;
        }
        .staff-invitation-fields .staff-auth-submit:hover:not(:disabled),
        .staff-invitation-login-link:hover {
          color: #fff;
          background: #df6820;
          transform: translateY(-1px);
          box-shadow: 0 5px 14px rgba(236,112,46,.2);
        }
        .staff-invitation-fields .staff-auth-submit:disabled {
          cursor: not-allowed;
          opacity: .65;
          transform: none;
          box-shadow: none;
        }
        .staff-invitation-loading {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 18px 0;
          color: #718096;
          font-size: 13px;
        }
        .staff-invitation-spinner { animation: staff-invitation-spin 900ms linear infinite; }
        .staff-invitation-result { display: flex; flex-direction: column; align-items: flex-start; gap: 15px; }
        .staff-invitation-result .staff-invitation-intro { margin: 0 0 4px; }
        .staff-invitation-success-icon { color: #16834a; background: #eaf8f0; }
        .staff-invitation-login-link { width: 100%; border-radius: 8px; }
        @media (max-width: 900px) {
          .staff-invitation-shell { grid-template-columns: minmax(0, 450px) !important; row-gap: 32px; }
          .staff-invitation-brand { order: 2; }
          .staff-invitation-form { order: 1; }
          .staff-invitation-brand-content { justify-content: center; }
        }
        @media (max-width: 480px) {
          .staff-invitation-card { padding: 26px 22px; }
          .staff-invitation-heading { gap: 10px; }
          .staff-invitation-heading h1, .staff-invitation-result h1 { font-size: 20px; }
          .staff-invitation-icon { width: 36px; height: 36px; flex-basis: 36px; }
          .staff-invitation-name-grid { gap: 11px; }
          .staff-invitation-brand-content { gap: 12px; }
          .staff-invitation-brand-content img { width: 76px; height: 76px; flex-basis: 76px; }
          .staff-invitation-divider { height: 64px; }
          .staff-invitation-brand-content .staff-auth-brand-headline { font-size: 14px; white-space: normal; }
          .staff-invitation-brand-content .staff-auth-brand-support { font-size: 11px; }
          .staff-invitation-brand-content .staff-auth-brand-tagline { font-size: 10px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .staff-invitation-brand, .staff-invitation-form { animation: none !important; }
          .staff-invitation-back, .staff-invitation-fields input, .staff-invitation-fields .staff-auth-submit, .staff-invitation-login-link { transition: none !important; }
          .staff-invitation-spinner { animation-duration: 1800ms; }
        }
      `}</style>
    </main>
  );
}
