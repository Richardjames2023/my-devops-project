"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, apiRequest, setAuthTokens } from "@/lib/api/client";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
          renderButton: (parent: HTMLElement, options: {
            theme?: "outline" | "filled_blue" | "filled_black";
            size?: "large" | "medium" | "small";
            text?: "signin_with" | "signup_with" | "continue_with" | "signin";
            shape?: "rectangular" | "pill" | "circle" | "square";
            width?: number;
          }) => void;
        };
      };
      maps?: {
        Map: new (element: HTMLElement, options: Record<string, unknown>) => {
          setCenter: (center: { lat: number; lng: number }) => void;
        };
        Marker: new (options: Record<string, unknown>) => {
          setPosition: (position: { lat: number; lng: number }) => void;
        };
      };
    };
    FB?: {
      init: (options: { appId: string; cookie: boolean; xfbml: boolean; version: string }) => void;
      login: (callback: (response: { authResponse?: { accessToken: string }; status?: string }) => void, options: { scope: string }) => void;
    };
    fbAsyncInit?: () => void;
  }
}

type SocialSession = { accessToken: string };
type VerificationPending = { verificationRequired: true; email: string; message: string };
type SocialAuthResult = SocialSession | VerificationPending;

export default function SocialAuthButtons() {
  const router = useRouter();
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const [facebookReady, setFacebookReady] = useState(false);
  const [busy, setBusy] = useState<"google" | "facebook" | "verification" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const googleInitialized = useRef(false);
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const facebookAppId = process.env.NEXT_PUBLIC_FACEBOOK_APP_ID;

  const completeSocialAuthentication = useCallback((result: SocialAuthResult) => {
    if ("verificationRequired" in result) {
      setPendingEmail(result.email);
      setNotice(result.message);
      setBusy(null);
      return;
    }
    setAuthTokens({ accessToken: result.accessToken });
    router.replace("/account");
  }, [router]);

  async function resendVerification() {
    if (!pendingEmail) return;
    setBusy("verification");
    setError("");
    try {
      const result = await apiRequest<{ message: string }>("/auth/verify-email/resend", {
        method: "POST",
        body: { email: pendingEmail },
      });
      setNotice(result.message);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "We couldn't resend the verification email.");
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (googleClientId) {
      const ready = () => {
        if (!window.google || googleInitialized.current) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async ({ credential }) => {
            setBusy("google");
            setError("");
            try {
              const result = await apiRequest<SocialAuthResult>("/auth/google", { method: "POST", body: { credential }, credentials: "include" });
              completeSocialAuthentication(result);
            } catch (cause) {
              setError(cause instanceof ApiError ? cause.message : "Google sign-in could not be completed.");
              setBusy(null);
            }
          },
        });
        googleInitialized.current = true;
        if (googleButtonRef.current) {
          window.google.accounts.id.renderButton(googleButtonRef.current, {
            theme: "outline",
            size: "large",
            text: "continue_with",
            shape: "rectangular",
            width: 280,
          });
        }
      };
      if (window.google) ready();
      else {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = ready;
        script.onerror = () => setError("Google sign-in could not be loaded.");
        document.head.appendChild(script);
      }
    }

    if (facebookAppId) {
      window.fbAsyncInit = () => {
        window.FB?.init({ appId: facebookAppId, cookie: true, xfbml: false, version: "v27.0" });
        setFacebookReady(Boolean(window.FB));
      };
      if (window.FB) {
        window.FB.init({ appId: facebookAppId, cookie: true, xfbml: false, version: "v27.0" });
        setFacebookReady(true);
      } else if (!document.querySelector('script[data-clickclickbuy-facebook="true"]')) {
        const script = document.createElement("script");
        script.dataset.clickclickbuyFacebook = "true";
        script.src = "https://connect.facebook.net/en_US/sdk.js";
        script.async = true;
        script.defer = true;
        script.crossOrigin = "anonymous";
        document.body.appendChild(script);
      }
    }
  }, [facebookAppId, googleClientId, router, completeSocialAuthentication]);

  function signInWithFacebook() {
    setError("");
    if (!facebookReady || !window.FB) {
      setError("Facebook sign-in is not configured. Please try again later.");
      return;
    }
    setBusy("facebook");
    window.FB.login(async (response) => {
      const token = response.authResponse?.accessToken;
      if (!token) {
        setBusy(null);
        setError("Facebook sign-in was cancelled or did not return permission.");
        return;
      }
      try {
        const result = await apiRequest<SocialAuthResult>("/auth/facebook", { method: "POST", body: { accessToken: token }, credentials: "include" });
        completeSocialAuthentication(result);
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : "Facebook sign-in could not be completed.");
        setBusy(null);
      }
    }, { scope: "email" });
  }

  return (
    <>
      <div className="customer-auth-socials">
        {googleClientId ? <div ref={googleButtonRef} aria-label="Continue with Google" /> : (
          <button type="button" disabled aria-label="Google sign-in unavailable">
            <span className="customer-auth-google-mark">G</span>Google sign-in unavailable
          </button>
        )}
        <button type="button" onClick={signInWithFacebook} disabled={!facebookReady || busy !== null} aria-label="Continue with Facebook">
          <span className="customer-auth-facebook-mark">f</span>{busy === "facebook" ? "Connecting..." : "Continue with Facebook"}
        </button>
      </div>
      {notice && (
        <div className="customer-auth-info" role="status">
          <p>{notice}</p>
          {pendingEmail && (
            <button type="button" onClick={resendVerification} disabled={busy !== null}>
              {busy === "verification" ? "Sending..." : "Resend verification email"}
            </button>
          )}
        </div>
      )}
      {error && <p className="customer-auth-error" role="alert">{error}</p>}
    </>
  );
}
