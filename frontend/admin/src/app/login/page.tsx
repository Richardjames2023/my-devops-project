"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, ShoppingBag } from "lucide-react";

export default function StaffLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [notice, setNotice] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError("");
    setPasswordError("");
    setNotice("");

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setEmailError("Enter your work email address.");
      return;
    }
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setPasswordError("Enter your password.");
      return;
    }

    setNotice("The staff sign-in service has not been connected yet. Your credentials have not been submitted.");
  }

  return (
    <main className="staff-auth-page">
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
          <label htmlFor="staff-login-email">Work email</label>
          <div className={`staff-auth-input ${emailError ? "has-error" : ""}`}>
            <Mail size={18} aria-hidden="true" />
            <input
              id="staff-login-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "staff-email-error" : undefined}
              onChange={(event) => {
                setEmail(event.target.value);
                setEmailError("");
                setNotice("");
              }}
              placeholder="you@clickclickbuy.com"
            />
          </div>
          {emailError && <p id="staff-email-error" className="staff-auth-field-error" role="alert">{emailError}</p>}

          <div className="staff-auth-password-heading">
            <label htmlFor="staff-login-password">Password</label>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
          <div className={`staff-auth-input ${passwordError ? "has-error" : ""}`}>
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              id="staff-login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              aria-invalid={Boolean(passwordError)}
              aria-describedby={passwordError ? "staff-password-error" : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                setPasswordError("");
                setNotice("");
              }}
              placeholder="Enter your password"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {passwordError && <p id="staff-password-error" className="staff-auth-field-error" role="alert">{passwordError}</p>}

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
    </main>
  );
}
