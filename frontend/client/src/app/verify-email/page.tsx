"use client";

import { useLayoutEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, MailCheck, XCircle } from "lucide-react";
import { ApiError, apiRequest } from "@/lib/api/client";

type Status = "verifying" | "success" | "error";
type VerificationResponse = { message: string };

// React Strict Mode replays effects during development. Share the in-flight
// request by token so a single-use verification token is never submitted twice.
const verificationRequests = new Map<string, Promise<VerificationResponse>>();

function verifyEmailToken(token: string): Promise<VerificationResponse> {
  const existingRequest = verificationRequests.get(token);
  if (existingRequest) return existingRequest;

  const request = apiRequest<VerificationResponse>("/auth/verify-email", {
    method: "POST",
    body: { token },
  });
  verificationRequests.set(token, request);
  // Allow a retry after a transient/network failure; keep successful results
  // cached so a remount cannot resubmit an already-consumed token.
  void request.catch(() => {
    if (verificationRequests.get(token) === request) {
      verificationRequests.delete(token);
    }
  });
  return request;
}

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<Status>("verifying");
  const [message, setMessage] = useState(
    "We're confirming your email address. This should only take a moment.",
  );

  useLayoutEffect(() => {
    let active = true;

    const currentUrl = new URL(window.location.href);
    const fragmentParams = new URLSearchParams(currentUrl.hash.slice(1));

    const fragmentToken = fragmentParams.get("token");
    const legacyToken = currentUrl.searchParams.get("token");
    const token = fragmentToken ?? legacyToken;

    // Remove verification tokens from the visible URL before submitting.
    if (fragmentToken !== null || legacyToken !== null) {
      if (fragmentToken !== null) {
        fragmentParams.delete("token");
        const remainingHash = fragmentParams.toString();
        currentUrl.hash = remainingHash ? `#${remainingHash}` : "";
      }

      currentUrl.searchParams.delete("token");

      window.history.replaceState(
        window.history.state,
        "",
        `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
      );
    }

    if (!token || token.length < 32 || token.length > 256) {
      setStatus("error");
      setMessage(
        "This verification link is incomplete or invalid. Request a new verification email and try again.",
      );

      return () => {
        active = false;
      };
    }

    verifyEmailToken(token)
      .then((result) => {
        if (active) {
          setStatus("success");
          setMessage(result.message);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setStatus("error");
          setMessage(
            cause instanceof ApiError
              ? cause.message
              : "We couldn't verify your email. Please request a new link and try again.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="customer-auth-page customer-auth-page--confirmation">
      <section
        className="customer-auth-card customer-auth-confirmation customer-auth-panel-enter"
        aria-live="polite"
      >
        <div className="customer-auth-confirmation__icon" aria-hidden="true">
          {status === "success" ? (
            <CheckCircle2 size={42} />
          ) : status === "error" ? (
            <XCircle size={42} />
          ) : (
            <MailCheck size={42} />
          )}
        </div>
        <p className="customer-auth-confirmation__eyebrow">
          CLICKCLICKBUY ACCOUNT
        </p>
        <h1>
          {status === "success"
            ? "Email verified!"
            : status === "error"
              ? "Verification unsuccessful"
              : "Verifying your email..."}
        </h1>
        <p className="customer-auth-confirmation__intro">{message}</p>
        {status === "success" ? (
          <Link className="customer-auth-confirmation__primary" href="/login">
            Continue to Sign In
          </Link>
        ) : status === "error" ? (
          <Link
            className="customer-auth-confirmation__primary"
            href="/register"
          >
            Return to registration
          </Link>
        ) : (
          <p className="customer-auth-confirmation__support">
            Please keep this page open.
          </p>
        )}
      </section>
    </div>
  );
}
