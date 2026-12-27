
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { stopNativeDeliveryTracking } from "@/lib/delivery-tracking-native";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000"
).replace(/\/$/, "");

const REQUEST_TIMEOUT_MS = 12_000;

export type DeliveryAgentAccount = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  status: string;
  emailVerifiedAt?: string | null;
  profile?: {
    id: string;
    agentCode: string;
    phone?: string | null;
    photoUrl?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    emergencyContactRelationship?: string | null;
    availabilityStatus:
      | "OFFLINE"
      | "AVAILABLE"
      | "ON_DELIVERY"
      | "UNAVAILABLE";
  } | null;
};

type SessionContextValue = {
  accessToken: string | null;
  account: DeliveryAgentAccount | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  request: (path: string, init?: RequestInit) => Promise<Response>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

let accessToken: string | null = null;
let refreshInFlight: Promise<void> | null = null;

async function rawRequest(
  path: string,
  init: RequestInit = {},
  token?: string | null,
): Promise<Response> {
  const headers = new Headers(init.headers);

  const isFormDataBody = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !isFormDataBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS,
  );

  const abortFromCaller = () => controller.abort();

  if (init.signal?.aborted) {
    controller.abort();
  } else {
    init.signal?.addEventListener("abort", abortFromCaller, {
      once: true,
    });
  }

  try {
    return await fetch(
      `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`,
      {
        ...init,
        headers,
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      },
    );
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export function DeliveryAgentSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [currentToken, setCurrentToken] = useState<string | null>(null);
  const [account, setAccount] = useState<DeliveryAgentAccount | null>(null);
  const [ready, setReady] = useState(false);

  const router = useRouter();
  const pathname = usePathname();

  const acceptToken = useCallback((token: string) => {
    accessToken = token;
    setCurrentToken(token);
  }, []);

  const loadProfile = useCallback(async (token: string) => {
    const response = await rawRequest(
      "/api/v1/delivery-agent-auth/me",
      {},
      token,
    );

    if (!response.ok) {
      throw new Error(
        "Your delivery partner session is no longer valid.",
      );
    }

    const payload = (await response.json()) as {
      account: DeliveryAgentAccount;
    };

    setAccount(payload.account);
  }, []);

  const refresh = useCallback(async () => {
    if (!refreshInFlight) {
      refreshInFlight = (async () => {
        const response = await rawRequest(
          "/api/v1/delivery-agent-auth/refresh",
          { method: "POST" },
        );

        if (!response.ok) {
          throw new Error("Delivery partner session expired");
        }

        const payload = (await response.json()) as {
          accessToken: string;
        };

        if (!payload.accessToken) {
          throw new Error(
            "Refresh response did not contain an access token",
          );
        }

        acceptToken(payload.accessToken);

        await loadProfile(payload.accessToken);
      })().finally(() => {
        refreshInFlight = null;
      });
    }

    await refreshInFlight;
  }, [acceptToken, loadProfile]);

  // Restore the delivery-agent session when the app loads.
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        await refresh();
      } catch {
        accessToken = null;

        if (active) {
          setCurrentToken(null);
          setAccount(null);
        }
      } finally {
        if (active) {
          setReady(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [refresh]);

  // Authenticate a delivery agent.
  const signIn = useCallback(
    async (email: string, password: string) => {
      const response = await rawRequest(
        "/api/v1/delivery-agent-auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        },
      );

      const payload = (await response.json().catch(() => ({}))) as {
        accessToken?: string;
        message?: string;
      };

      if (!response.ok || !payload.accessToken) {
        throw new Error(
          payload.message ||
            "Unable to sign in. Check your details and try again.",
        );
      }

      acceptToken(payload.accessToken);

      await loadProfile(payload.accessToken);
    },
    [acceptToken, loadProfile],
  );

  // Sign out and stop native GPS tracking.
  const signOut = useCallback(async () => {
    try {
      await stopNativeDeliveryTracking();

      await rawRequest(
        "/api/v1/delivery-agent-auth/logout",
        { method: "POST" },
      );
    } finally {
      accessToken = null;
      setCurrentToken(null);
      setAccount(null);

      router.replace("/delivery-agent/login");
    }
  }, [router]);

  // Authenticated API requests with automatic token refresh.
  const request = useCallback(
    async (path: string, init: RequestInit = {}) => {
      let response = await rawRequest(path, init, accessToken);

      if (response.status === 401) {
        try {
          await refresh();

          // Do not reuse an aborted signal from the first request.
          const retryInit: RequestInit = { ...init, signal: undefined };

          response = await rawRequest(
            path,
            retryInit,
            accessToken,
          );
        } catch {
          accessToken = null;
          setCurrentToken(null);
          setAccount(null);

          if (
            ![
              "/delivery-agent/login",
              "/delivery-agent/accept-invitation",
            ].includes(pathname)
          ) {
            router.replace("/delivery-agent/login");
          }
        }
      }

      return response;
    },
    [pathname, refresh, router],
  );

  const value = useMemo(
    () => ({
      accessToken: currentToken,
      account,
      ready,
      signIn,
      signOut,
      request,
    }),
    [currentToken, account, ready, signIn, signOut, request],
  );

  return (
    <SessionContext.Provider value={value}>
      {children}
    </SessionContext.Provider>
  );
}

export function useDeliveryAgentSession() {
  const value = useContext(SessionContext);

  if (!value) {
    throw new Error(
      "useDeliveryAgentSession must be used inside DeliveryAgentSessionProvider",
    );
  }

  return value;
}
