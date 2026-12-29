"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useDeliveryAgentSession } from "@/lib/delivery-agent-session";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShoppingBag } from "lucide-react";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email address.").email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

type LoginErrors = { email?: string; password?: string };

export default function DeliveryAgentLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isCompactViewport, setIsCompactViewport] = useState(false);
  const { signIn } = useDeliveryAgentSession();
  const router = useRouter();

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const main = document.querySelector<HTMLElement>("main.delivery-agent-login-shell");
    if (!main) return;

    const mobileProperties = [
      "display",
      "flex-direction",
      "justify-content",
      "align-items",
      "align-content",
      "gap",
      "height",
      "min-height",
      "max-height",
      "padding",
      "box-sizing",
      "grid-template-columns",
      "grid-auto-rows",
      "overflow-y",
    ];

    const updateViewport = () => {
      const compact = media.matches;
      setIsCompactViewport(compact);

      if (!compact) {
        mobileProperties.forEach((property) => main.style.removeProperty(property));
        return;
      }

      // Use the visible WebView viewport, not a CSS viewport unit that may include
      // the browser's hidden/expanded chrome on Android devices.
      const viewportHeight = Math.round(
        window.visualViewport?.height ?? window.innerHeight,
      );
      const layout: Record<string, string> = {
        display: "flex",
        "flex-direction": "column",
        "justify-content": "center",
        "align-items": "center",
        "align-content": "center",
        gap: "22px",
        height: `${viewportHeight}px`,
        "min-height": `${viewportHeight}px`,
        "max-height": "none",
        padding: "24px 16px",
        "box-sizing": "border-box",
        "grid-template-columns": "none",
        "grid-auto-rows": "auto",
        "overflow-y": "auto",
      };

      Object.entries(layout).forEach(([property, value]) => {
        main.style.setProperty(property, value, "important");
      });
    };

    updateViewport();
    media.addEventListener("change", updateViewport);
    window.addEventListener("resize", updateViewport);
    window.visualViewport?.addEventListener("resize", updateViewport);

    const html = document.documentElement;
    const body = document.body;
    const previousHtmlBackground = html.style.background;
    const previousBodyBackground = body.style.background;
    const previousBodyMinHeight = body.style.minHeight;
    const previousHtmlHeight = html.style.height;
    const previousHtmlBackgroundAttachment = html.style.backgroundAttachment;
    const previousHtmlBackgroundSize = html.style.backgroundSize;
    const previousHtmlMinHeight = html.style.minHeight;
    const previousBodyHeight = body.style.height;
    const previousBodyMargin = body.style.margin;
    const gradient = "linear-gradient(112deg, #26084f 0%, #351078 38%, #283f9b 100%)";
    html.style.background = gradient;
    html.style.backgroundAttachment = "fixed";
    html.style.backgroundSize = "cover";
    html.style.minHeight = "100%";
    body.style.background = "transparent";
    body.style.minHeight = "100dvh";
    body.style.height = "auto";
    body.style.margin = "0";

    return () => {
      media.removeEventListener("change", updateViewport);
      window.removeEventListener("resize", updateViewport);
      window.visualViewport?.removeEventListener("resize", updateViewport);
      mobileProperties.forEach((property) => main.style.removeProperty(property));
      html.style.background = previousHtmlBackground;
      html.style.height = previousHtmlHeight;
      html.style.backgroundAttachment = previousHtmlBackgroundAttachment;
      html.style.backgroundSize = previousHtmlBackgroundSize;
      html.style.minHeight = previousHtmlMinHeight;
      body.style.background = previousBodyBackground;
      body.style.minHeight = previousBodyMinHeight;
      body.style.height = previousBodyHeight;
      body.style.margin = previousBodyMargin;
    };
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("passwordReset") === "success") {
      setNotice("Your password has been reset. Sign in with your new password.");
    }
  }, []);

  function validate(values: { email: string; password: string }) {
    const result = loginSchema.safeParse(values);
    if (result.success) return {};
    const next: LoginErrors = {};
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if ((field === "email" || field === "password") && !next[field]) {
        next[field] = issue.message;
      }
    }
    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setNotice("");
    setError("");
    const result = loginSchema.safeParse({ email, password });
    if (!result.success) {
      setErrors(validate({ email, password }));
      return;
    }
    setErrors({});

    setLoading(true);
    try {
      await signIn(result.data.email, result.data.password);
      setPassword("");
      router.replace("/delivery-agent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function updateEmail(value: string) {
    setEmail(value);
    setNotice("");
    setError("");
    if (submitted) setErrors(validate({ email: value, password }));
    else setErrors((current) => ({ ...current, email: undefined }));
  }

  function updatePassword(value: string) {
    setPassword(value);
    setNotice("");
    setError("");
    if (submitted) setErrors(validate({ email, password: value }));
    else setErrors((current) => ({ ...current, password: undefined }));
  }

  return (
    <main
      className="staff-auth-shell delivery-agent-login-shell"
      style={{
        position: "relative",
        isolation: "isolate",
        display: isCompactViewport ? "flex" : "grid",
        flexDirection: isCompactViewport ? "column" : undefined,
        gridTemplateColumns: isCompactViewport ? undefined : "minmax(0, 650px) minmax(410px, 450px)",
        alignContent: "center",
        justifyContent: "center",
        alignItems: "center",
        gap: isCompactViewport ? 22 : 56,
        width: "100%",
        maxWidth: isCompactViewport ? "100%" : 1520,
        minWidth: 0,
        minHeight: "100dvh",
        height: isCompactViewport ? "100dvh" : "auto",
        boxSizing: "border-box",
        margin: "0 auto",
        color: "#fff",
        background: "transparent",
        overflowY: isCompactViewport ? "auto" : undefined,
        padding: isCompactViewport ? "24px 16px" : "48px 24px 72px",
      }}
    >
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
          alignItems: "stretch",
          width: "100%",
          maxWidth: isCompactViewport ? "100%" : 650,
          padding: 0,
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: isCompactViewport ? 6 : 18, width: "100%", minWidth: 0, flexWrap: "nowrap" }}>
          <img
            src="/logo-primary.svg"
            alt="ClickClickBuy"
            width="112"
            height="112"
            style={{ display: "block", width: isCompactViewport ? 54 : 92, height: isCompactViewport ? 54 : 92, flex: isCompactViewport ? "0 0 54px" : "0 0 92px", objectFit: "contain" }}
          />
          <span aria-hidden="true" style={{ display: "block", width: 1, height: isCompactViewport ? 48 : 82, flex: "0 0 1px", background: "rgba(255,255,255,.42)" }} />
          <div style={{ minWidth: 0, flex: "1 1 auto" }}>
            <p className="staff-auth-brand-headline" style={{ margin: 0, color: "#fff", fontSize: isCompactViewport ? 10 : 15, fontWeight: 650, lineHeight: 1.3, letterSpacing: "-.025em", whiteSpace: "nowrap", overflowWrap: "normal", flexShrink: 0 }}>
              One connected team. <span style={{ color: "#f0782c" }}>Every operation.</span>
            </p>
            <p className="staff-auth-brand-support" style={{ margin: "9px 0 0", color: "#fff", fontSize: isCompactViewport ? 8.5 : 14, lineHeight: 1.5, whiteSpace: "normal" }}>
              Orders, inventory and customer experience.
            </p>
            <p className="staff-auth-brand-tagline" style={{ margin: "5px 0 0", color: "#f0782c", fontSize: isCompactViewport ? 8 : 13, lineHeight: 1.45, whiteSpace: "normal" }}>
              All moving together in one workspace.
            </p>
          </div>
        </div>
      </section>

      <section
        className="staff-auth-form-panel"
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          minWidth: 0,
          width: "100%",
          maxWidth: "100%",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
      <section
        className="staff-auth-card"
        aria-labelledby="staff-login-title"
        style={{
          width: isCompactViewport ? "100%" : "450px",
          maxWidth: "100%",
          boxSizing: "border-box",
          padding: isCompactViewport ? "26px 22px" : "30px 32px",
          border: "1px solid rgba(255,255,255,.8)",
          borderRadius: 9,
          background: "#fff",
          boxShadow: "0 18px 48px rgba(12,5,42,.2)",
        }}
      >
        <div className="staff-auth-card-heading">
          <div className="staff-auth-join" style={{ flexWrap: "nowrap", whiteSpace: "nowrap", justifyContent: "center", fontSize: isCompactViewport ? 9 : undefined, letterSpacing: isCompactViewport ? ".06em" : undefined }}>
            <ShoppingBag size={23} strokeWidth={2.2} aria-hidden="true" />
            <span>CLICKCLICKBUY DELIVERY PARTNER ACCESS</span>
          </div>
        </div>

        <h1 id="staff-login-title">Welcome back</h1>
        <p className="staff-auth-intro delivery-agent-login-intro">
          Sign in with your delivery partner account to access your delivery workspace.
        </p>

        <form onSubmit={handleSubmit} noValidate className="staff-auth-form" aria-busy={loading}>
          <div className="staff-auth-field">
            <label htmlFor="staff-login-email">Work email *</label>
            <div className={`staff-auth-input ${errors.email || error ? "has-error" : ""}`}>
              <Mail size={18} aria-hidden="true" />
              <input
                id="staff-login-email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                autoComplete="username"
                required
                value={email}
                aria-invalid={Boolean(errors.email || error)}
                aria-describedby={errors.email ? "staff-email-error" : undefined}
                onBlur={() => {
                  if (submitted) setErrors((current) => ({ ...current, email: validate({ email, password }).email }));
                }}
                onChange={(event) => updateEmail(event.target.value)}
                placeholder="you@example.com"
              />
              {errors.email && <span id="staff-email-error" className="staff-auth-field-error" role="alert">{errors.email}</span>}
            </div>
          </div>

          <div className="staff-auth-field">
            <div className="staff-auth-password-heading">
              <label htmlFor="staff-login-password">Password *</label>
              {!isCompactViewport && <span className="staff-auth-password-help text-xs text-slate-500">Need help? Contact your operations manager.</span>}
            </div>
            <div className={`staff-auth-input ${errors.password || error ? "has-error" : ""}`}>
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                id="staff-login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                aria-invalid={Boolean(errors.password || error)}
                aria-describedby={errors.password ? "staff-password-error" : error ? "staff-login-error" : undefined}
                onBlur={() => {
                  if (submitted) setErrors((current) => ({ ...current, password: validate({ email, password }).password }));
                }}
                onChange={(event) => updatePassword(event.target.value)}
                placeholder="Enter your password"
              />
              <button
                type="button"
                className="staff-auth-password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              {errors.password && <span id="staff-password-error" className="staff-auth-field-error" role="alert">{errors.password}</span>}{error && !errors.password && <span id="staff-login-error" className="staff-auth-field-error" role="alert">{error}</span>}
            </div>
          </div>

          <button className="staff-auth-submit" type="submit" disabled={loading} style={loading ? { opacity: 0.7, cursor: "not-allowed" } : undefined}>
            {loading ? (
              <>
                <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                Signing in…
              </>
            ) : "Sign In"}
          </button>

          {notice && <p className="staff-auth-feedback staff-auth-feedback--notice" role="status">{notice}</p>}
        </form>

      </section>
      </section>

      <footer
        className="staff-auth-copyright"
        style={{
          position: isCompactViewport ? "static" : "absolute",
          right: isCompactViewport ? undefined : 0,
          bottom: isCompactViewport ? undefined : 25,
          left: isCompactViewport ? undefined : 0,
          zIndex: 1,
          color: "rgba(255,255,255,.58)",
          fontSize: 11,
          textAlign: "center",
          width: "100%",
          flex: "0 0 auto",
          marginTop: isCompactViewport ? 0 : undefined,
        }}
      >© 2026 ClickClickBuy. All rights reserved.</footer>
    </main>
  );
}
