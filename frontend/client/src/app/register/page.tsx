"use client";

import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Eye, EyeOff, MailCheck, ShoppingBag } from "lucide-react";
import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api/client";
import TurnstileWidget from "@/components/security/TurnstileWidget";
import SocialAuthButtons from "@/components/SocialAuthButtons";

const registrationSchema = z.object({
  firstName: z.string().trim().min(2, "Enter your first name (at least 2 characters).").max(50, "First name must be 50 characters or fewer.").regex(/^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u, "Use letters, spaces, apostrophes or hyphens only."),
  lastName: z.string().trim().min(2, "Enter your last name (at least 2 characters).").max(50, "Last name must be 50 characters or fewer.").regex(/^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u, "Use letters, spaces, apostrophes or hyphens only."),
  email: z.string().trim().email("Enter a valid email address.").max(254, "Email address is too long."),
  phone: z.string().trim().min(1, "Enter your Nigerian mobile number.").refine((value) => /^(?:0[789]\d{9}|[789]\d{9})$/.test(value.replace(/[\s().-]/g, "")), "Enter a valid Nigerian mobile number, e.g. 08012345678."),
  password: z.string().min(8, "Use at least 8 characters for your password.").max(128, "Password must be 128 characters or fewer."),
  confirmPassword: z.string().min(1, "Please confirm your password."),
  acceptPolicies: z.literal(true, { error: "You must accept the Terms & Conditions and Privacy Policy to create an account." }),
}).superRefine((values, context) => {
  if (values.password !== values.confirmPassword) {
    context.addIssue({
      code: "custom",
      path: ["confirmPassword"],
      message: "The passwords do not match. Check both fields and try again.",
    });
  }
});

type RegistrationValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
};

type RegistrationField = keyof RegistrationValues | "acceptPolicies";
type RegistrationErrors = Partial<Record<RegistrationField, string>>;

const initialForm: RegistrationValues = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
};

export default function RegisterPage() {
  const [form, setForm] = useState(initialForm);
  const [acceptPolicies, setAcceptPolicies] = useState(false);
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [notice, setNotice] = useState("");
  const [registrationEmail, setRegistrationEmail] = useState("");
  const [isExistingAccountConflict, setIsExistingAccountConflict] = useState(false);
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [resendSubmitted, setResendSubmitted] = useState(false);
  const [resendNotice, setResendNotice] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [website, setWebsite] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
  const passwordChecks = [
    { label: "At least 8 characters", met: form.password.length >= 8 },
    { label: "12 or more characters is stronger", met: form.password.length >= 12 },
    { label: "Uppercase and lowercase letters", met: /[a-z]/.test(form.password) && /[A-Z]/.test(form.password) },
    { label: "At least one number", met: /[0-9]/.test(form.password) },
    { label: "A symbol (such as !, @ or #)", met: /[^A-Za-z0-9]/.test(form.password) },
  ];
  const passwordStrengthScore = (form.password.length >= 8 ? 1 : 0) + (form.password.length >= 12 ? 1 : 0) + passwordChecks.slice(2).filter((check) => check.met).length;
  const passwordStrength = !form.password ? null : passwordStrengthScore <= 1 ? "Weak" : passwordStrengthScore <= 3 ? "Fair" : passwordStrengthScore === 4 ? "Good" : "Strong";

  const handleTurnstileVerify = useCallback((token: string) => {
    setTurnstileToken(token);
    setNotice("");
  }, []);
  const handleTurnstileExpire = useCallback(() => setTurnstileToken(null), []);
  const handleTurnstileError = useCallback(() => {
    setTurnstileToken(null);
    setNotice("The security check could not load. Please refresh the page and try again.");
  }, []);

  function validateField(field: RegistrationField) {
    const result = registrationSchema.safeParse({ ...form, acceptPolicies });
    const issue = result.success ? undefined : result.error.issues.find((item) => item.path[0] === field);
    setErrors((current) => ({ ...current, [field]: issue?.message }));
  }

  function updateField(field: keyof RegistrationValues, value: string) {
    const nextForm = { ...form, [field]: value };
    setForm(nextForm);
    setNotice("");

    if (submitted) {
      const result = registrationSchema.safeParse({ ...nextForm, acceptPolicies });
      const relevantIssues = result.success
        ? []
        : result.error.issues.filter((issue) =>
            issue.path[0] === field ||
            (field === "password" && issue.path[0] === "confirmPassword"),
          );
      setErrors((current) => ({
        ...current,
        [field]: relevantIssues.find((issue) => issue.path[0] === field)?.message,
        ...(field === "password"
          ? { confirmPassword: relevantIssues.find((issue) => issue.path[0] === "confirmPassword")?.message }
          : {}),
      }));
    } else {
      setErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  async function submitRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setNotice("");

    const result = registrationSchema.safeParse({ ...form, acceptPolicies });
    if (!result.success) {
      const nextErrors: RegistrationErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as RegistrationField;
        if (!nextErrors[field]) nextErrors[field] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    if (!turnstileToken) {
      setNotice("Please complete the security check before creating your account.");
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      await apiRequest<{ message: string }>("/auth/register", {
        method: "POST",
        body: {
          firstName: result.data.firstName,
          lastName: result.data.lastName,
          email: result.data.email.toLowerCase(),
          phone: `+234${result.data.phone.replace(/[\\s().-]/g, "").replace(/^0/, "")}`,
          password: result.data.password,
          turnstileToken,
          website,
        },
      });
      setRegistrationEmail(result.data.email.toLowerCase());
      setIsExistingAccountConflict(false);
      setResendSubmitted(false);
      setResendNotice("");
      setNotice("");
      setForm(initialForm);
      setAcceptPolicies(false);
      setSubmitted(false);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setRegistrationEmail(result.data.email.toLowerCase());
        setIsExistingAccountConflict(true);
        setResendSubmitted(false);
        setResendNotice("");
      } else {
        setNotice(cause instanceof ApiError ? cause.message : "We couldn't complete registration. Please try again.");
      }
    } finally {
      setTurnstileToken(null);
      setTurnstileResetKey((current) => current + 1);
      setIsSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!registrationEmail || isResendingVerification || resendSubmitted) return;

    setIsResendingVerification(true);
    setResendNotice("");

    try {
      await apiRequest<{ message: string }>("/auth/verify-email/resend", {
        method: "POST",
        body: { email: registrationEmail },
      });
      setResendSubmitted(true);
      setResendNotice("If an unverified account exists for this email, a verification link will be sent. Please check your inbox and spam folder.");
    } catch (cause) {
      setResendNotice(cause instanceof ApiError ? cause.message : "We couldn't process your request. Please try again later.");
    } finally {
      setIsResendingVerification(false);
    }
  }

  function fieldProps(field: RegistrationField) {
    return {
      "aria-invalid": Boolean(errors[field]),
      "aria-describedby": errors[field] ? `reg-${field}-error` : undefined,
      onBlur: () => {
        if (submitted) validateField(field);
      },
    };
  }

  function fieldError(field: RegistrationField) {
    return errors[field] ? (
      <span className={`customer-auth-field-error customer-auth-field-error--${field}`} id={`reg-${field}-error`} role="alert">
        {errors[field]}
      </span>
    ) : null;
  }

  if (registrationEmail) {
    return (
      <div className="customer-auth-page customer-auth-page--confirmation">
        <section className="customer-auth-card customer-auth-confirmation customer-auth-panel-enter" aria-labelledby="registration-success-title">
          <div className="customer-auth-confirmation__icon" aria-hidden="true">
            <MailCheck size={42} strokeWidth={1.8} />
          </div>
          <p className="customer-auth-confirmation__eyebrow">WELCOME TO CLICKCLICKBUY</p>
          <h1 id="registration-success-title">
            {isExistingAccountConflict ? "Check your email" : "Your account is created!"}
          </h1>
          <p className="customer-auth-confirmation__intro">
            {isExistingAccountConflict
              ? "We couldn't complete a new registration with this email. If you've registered before and haven't verified your address, you can request another verification link below."
              : "You're one step away from shopping with us. Verify your email address to activate your account."}
          </p>
          <div className="customer-auth-confirmation__email">
            <span className="customer-auth-confirmation__email-icon"><MailCheck size={21} /></span>
            <div>
              <span className="customer-auth-confirmation__label">Verification email address</span>
              <strong>{registrationEmail}</strong>
            </div>
          </div>
          <div className="customer-auth-confirmation__steps">
            <h2>What happens next?</h2>
            <div className="customer-auth-confirmation__step"><span>1</span><p>Open the verification email sent to the address above.</p></div>
            <div className="customer-auth-confirmation__step"><span>2</span><p>Click the verification link to confirm your email address.</p></div>
            <div className="customer-auth-confirmation__step"><span>3</span><p>Return here and sign in to start shopping.</p></div>
          </div>
          <div className="customer-auth-confirmation__notice" role="status">
            <CheckCircle2 size={19} />
            <p>Email verification is required before you can sign in. If the message hasn&apos;t arrived, check your spam folder or try again later.</p>
          </div>
          {isExistingAccountConflict && (
            <div className="customer-auth-resend">
              <button
                type="button"
                className="customer-auth-confirmation__primary"
                onClick={handleResendVerification}
                disabled={isResendingVerification || resendSubmitted}
              >
                {isResendingVerification
                  ? "Sending verification email..."
                  : resendSubmitted
                    ? "Request submitted"
                    : "Resend verification email"}
              </button>
              {resendNotice && <p role="status" aria-live="polite">{resendNotice}</p>}
            </div>
          )}
          <Link className="customer-auth-confirmation__primary" href="/login">Continue to Sign In <ArrowRight size={18} /></Link>
          <p className="customer-auth-confirmation__support">Need help? <Link href="/help">Visit our Help Centre</Link></p>
        </section>
      </div>
    );
  }

  return (
    <div className="customer-auth-page">
      <section className="customer-auth-card">
        <div className="customer-auth-card-heading customer-auth-card-heading--center">
          <div className="customer-auth-join">
            <ShoppingBag size={21} strokeWidth={2.2} aria-hidden="true" />
            <span>JOIN CLICKCLICKBUY</span>
          </div>
        </div>
        <h1>Create your account</h1>
        <p className="customer-auth-intro">
          A better everyday shopping experience starts here.
        </p>

        <SocialAuthButtons />

        <div className="customer-auth-divider">
          <span>OR SIGN UP WITH EMAIL</span>
        </div>

        <form onSubmit={submitRegistration} className="customer-auth-form" noValidate>
          <div className="customer-auth-form-fields">
            <div className="customer-auth-field">
              <label htmlFor="reg-first">First name *</label>
              <input id="reg-first" autoComplete="given-name" required maxLength={50} placeholder="Enter your first name"
                value={form.firstName} {...fieldProps("firstName")}
                onChange={(event) => updateField("firstName", event.target.value)} />
              {fieldError("firstName")}
            </div>

            <div className="customer-auth-field">
              <label htmlFor="reg-last">Last name *</label>
              <input id="reg-last" autoComplete="family-name" required maxLength={50} placeholder="Enter your last name"
                value={form.lastName} {...fieldProps("lastName")}
                onChange={(event) => updateField("lastName", event.target.value)} />
              {fieldError("lastName")}
            </div>

            <div className="customer-auth-field">
              <label htmlFor="reg-email">Email address *</label>
              <input id="reg-email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com"
                value={form.email} {...fieldProps("email")}
                onChange={(event) => updateField("email", event.target.value)} />
              {fieldError("email")}
            </div>

            <div className="customer-auth-field">
              <label htmlFor="reg-phone">Phone number *</label>
              <div className="customer-auth-phone-control">
                <span className="customer-auth-phone-prefix" aria-hidden="true"><span className="customer-auth-nigeria-flag">🇳🇬</span><span>+234</span></span>
                <input id="reg-phone" type="tel" inputMode="numeric" autoComplete="tel-national"
                  required maxLength={14} value={form.phone} {...fieldProps("phone")}
                  onChange={(event) => updateField("phone", event.target.value.replace(/[^0-9\s().-]/g, ""))}
                  placeholder="801 234 5678" />
              </div>
              {fieldError("phone")}
            </div>

            <div className="customer-auth-field">
              <label htmlFor="reg-password">Password *</label>
              <div className="customer-auth-password-control">
                <input id="reg-password" type={showPassword ? "text" : "password"}
                  autoComplete="new-password" required minLength={8} maxLength={128} placeholder="Create a password"
                  value={form.password} {...fieldProps("password")}
                  onChange={(event) => updateField("password", event.target.value)} />
                <button type="button" className="customer-auth-password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}>
                  {showPassword ? <EyeOff size={21} /> : <Eye size={21} />}
                </button>
                {fieldError("password")}
              </div>
              <div className="customer-auth-password-guidance" aria-live="polite">
                <div className="customer-auth-password-guidance__top">
                  {passwordStrength && <strong className={`is-${passwordStrength.toLowerCase()}`}>{passwordStrength}</strong>}
                </div>
                <div className="customer-auth-password-strength" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((level) => <span key={level} className={passwordStrengthScore >= level ? `is-${passwordStrength?.toLowerCase()}` : ""} />)}
                </div>

              </div>
            </div>

            <div className="customer-auth-field">
              <label htmlFor="reg-confirm-password">Confirm password *</label>
              <div className="customer-auth-password-control">
                <input id="reg-confirm-password" type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password" required maxLength={128} placeholder="Re-enter your password"
                  value={form.confirmPassword} {...fieldProps("confirmPassword")}
                  onChange={(event) => updateField("confirmPassword", event.target.value)} />
                <button type="button" className="customer-auth-password-toggle"
                  onClick={() => setShowConfirmPassword((visible) => !visible)}
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  aria-pressed={showConfirmPassword}>
                  {showConfirmPassword ? <EyeOff size={21} /> : <Eye size={21} />}
                </button>
                {fieldError("confirmPassword")}
              </div>
            </div>
          </div>

          <div className="customer-auth-policy">
            <input id="reg-accept-policies" type="checkbox" name="acceptPolicies" required
              checked={acceptPolicies} aria-invalid={Boolean(errors.acceptPolicies)}
              aria-describedby={errors.acceptPolicies ? "reg-acceptPolicies-error" : undefined}
              onChange={(event) => {
                const checked = event.target.checked;
                setAcceptPolicies(checked);
                setErrors((current) => ({
                  ...current,
                  acceptPolicies: checked || !submitted
                    ? undefined
                    : "You must accept the Terms & Conditions and Privacy Policy to create an account.",
                }));
              }} />
            <div className="customer-auth-policy-copy">
              <label htmlFor="reg-accept-policies">
                I have read and agree to the{" "}
                <Link href="/terms-and-conditions" target="_blank">Terms &amp; Conditions</Link>
                {" "}and{" "}
                <Link href="/privacy-policy" target="_blank">Privacy Policy</Link>.
              </label>
              {fieldError("acceptPolicies")}
            </div>
          </div>

          <div className="customer-auth-honeypot" aria-hidden="true" hidden>
            <label htmlFor="reg-website">Leave this field empty</label>
            <input id="reg-website" name="website" type="text" tabIndex={-1}
              autoComplete="off" value={website}
              onChange={(event) => setWebsite(event.target.value)} />
          </div>

          <TurnstileWidget
            siteKey={turnstileSiteKey}
            resetKey={turnstileResetKey}
            onVerify={handleTurnstileVerify}
            onExpire={handleTurnstileExpire}
            onError={handleTurnstileError}
          />

          <button className="customer-auth-submit" type="submit"
            disabled={isSubmitting || !turnstileToken}>
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        {notice && <p className="customer-auth-info customer-auth-panel-enter" role="status">{notice}</p>}

        <p className="customer-auth-footnote">
          Already have a ClickClickBuy account? <Link href="/login">Sign in</Link>
        </p>
      </section>
    </div>
  );
}
