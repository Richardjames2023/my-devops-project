"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, ShoppingBag } from "lucide-react";

type LoginErrors = { email?: string; password?: string };

export default function StaffLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [notice, setNotice] = useState("");

  function validate(values: { email: string; password: string }) {
    const next: LoginErrors = {};
    const normalizedEmail = values.email.trim();
    if (!normalizedEmail) next.email = "Enter your work email address.";
    else if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)) {
      next.email = "Enter a valid email address.";
    }
    if (!values.password) next.password = "Enter your password.";
    return next;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setNotice("");
    const nextErrors = validate({ email, password });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setNotice("The staff sign-in service has not been connected yet. Your credentials have not been submitted.");
  }

  function updateEmail(value: string) {
    setEmail(value);
    setNotice("");
    if (submitted) setErrors(validate({ email: value, password }));
    else setErrors((current) => ({ ...current, email: undefined }));
  }

  function updatePassword(value: string) {
    setPassword(value);
    setNotice("");
    if (submitted) setErrors(validate({ email, password: value }));
    else setErrors((current) => ({ ...current, password: undefined }));
  }

  return (
    <main
      className="staff-auth-shell"
      style={{
        position: "relative",
        isolation: "isolate",
        display: "grid",
        minHeight: "100dvh",
        gridTemplateColumns: "minmax(0, 1fr) minmax(440px, .92fr)",
        alignItems: "center",
        overflow: "hidden",
        padding: "64px clamp(36px, 7vw, 120px) 76px",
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
        className="staff-auth-brand-panel"
        aria-label="ClickClickBuy operations"
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          minWidth: 0,
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "flex-start",
          padding: "24px clamp(12px, 3vw, 54px) 24px 0",
        }}
      >
        <div className="staff-auth-brand-lockup">
          <span className="staff-auth-brand-mark" style={{display:"grid",width:48,height:48,flex:"0 0 48px",placeItems:"center",borderRadius:12,color:"#fff",background:"#FD6800",boxShadow:"0 8px 25px rgba(253,104,0,.28)"}}>
            <ShoppingBag size={27} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="staff-auth-brand-name" style={{color:"#fff",fontSize:"clamp(25px, 2.2vw, 34px)",fontWeight:800,letterSpacing:"-.065em",lineHeight:1,whiteSpace:"nowrap"}}>ClickClick<span>Buy</span></span>
          <span className="staff-auth-brand-divider" style={{width:1,height:38,margin:"0 3px 0 8px",background:"rgba(255,255,255,.38)"}} />
          <span className="staff-auth-brand-suite" style={{color:"rgba(255,255,255,.86)",fontSize:13,fontWeight:600,lineHeight:1.3}}>Commerce<br />operations</span>
        </div>
        <p className="staff-auth-brand-tagline" style={{margin:"24px 0 0 61px",color:"rgba(255,255,255,.78)",fontSize:"clamp(15px, 1.25vw, 19px)",fontWeight:400,lineHeight:1.65}}>
          Orders, inventory and customer experience —<br className="hidden sm:block" />
          all moving together in one workspace.
        </p>
        <div className="staff-auth-brand-footer" style={{display:"flex",alignItems:"center",gap:8,margin:"58px 0 0 61px",color:"rgba(255,255,255,.62)",fontSize:12,letterSpacing:".015em"}}>
          <ShieldCheck size={15} aria-hidden="true" />
          <span>One connected team. Every operation.</span>
        </div>
      </section>

      <section
        className="staff-auth-form-panel"
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          minWidth: 0,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
      <section className="staff-auth-card" aria-labelledby="staff-login-title">
        <div className="staff-auth-card-heading">
          <div className="staff-auth-join">
            <ShoppingBag size={23} strokeWidth={2.2} aria-hidden="true" />
            <span>CLICKCLICKBUY STAFF ACCESS</span>
          </div>
        </div>

        <h1 id="staff-login-title">Welcome back</h1>
        <p className="staff-auth-intro">
          Sign in with your work account to access your operations workspace.
        </p>

        <form onSubmit={handleSubmit} noValidate className="staff-auth-form">
          <div className="staff-auth-field">
            <label htmlFor="staff-login-email">Work email *</label>
            <div className={`staff-auth-input ${errors.email ? "has-error" : ""}`}>
              <Mail size={18} aria-hidden="true" />
              <input
                id="staff-login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "staff-email-error" : undefined}
                onBlur={() => {
                  if (submitted) setErrors((current) => ({ ...current, email: validate({ email, password }).email }));
                }}
                onChange={(event) => updateEmail(event.target.value)}
                placeholder="you@clickclickbuy.com"
              />
              {errors.email && <span id="staff-email-error" className="staff-auth-field-error" role="alert">{errors.email}</span>}
            </div>
          </div>

          <div className="staff-auth-field">
            <div className="staff-auth-password-heading">
              <label htmlFor="staff-login-password">Password *</label>
              <Link href="/forgot-password">Forgot password?</Link>
            </div>
            <div className={`staff-auth-input ${errors.password ? "has-error" : ""}`}>
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                id="staff-login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? "staff-password-error" : undefined}
                onBlur={() => {
                  if (submitted) setErrors((current) => ({ ...current, password: validate({ email, password }).password }));
                }}
                onChange={(event) => updatePassword(event.target.value)}
                placeholder="Enter your password"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              {errors.password && <span id="staff-password-error" className="staff-auth-field-error" role="alert">{errors.password}</span>}
            </div>
          </div>

          <button className="staff-auth-submit" type="submit">
            Sign In
          </button>

          {notice && <p className="staff-auth-feedback staff-auth-feedback--notice" role="status">{notice}</p>}
        </form>

        <p className="staff-auth-footnote">Access is restricted to authorized ClickClickBuy team members.</p>
        <div className="staff-auth-security">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>Secure staff access</span>
        </div>
      </section>
      </section>

      <footer
        className="staff-auth-copyright"
        style={{
          position: "absolute",
          right: 0,
          bottom: 25,
          left: 0,
          zIndex: 1,
          color: "rgba(255,255,255,.58)",
          fontSize: 11,
          textAlign: "center",
        }}
      >© 2026 ClickClickBuy. All rights reserved.</footer>
    </main>
  );
}
