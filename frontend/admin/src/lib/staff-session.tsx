"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/[/]$/, "");
type StaffProfile = { id: string; email: string; firstName?: string; lastName?: string; roles?: Array<{ name: string }>; permissions?: string[] };
type SessionContextValue = {
  accessToken: string | null;
  staff: StaffProfile | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  request: (path: string, init?: RequestInit) => Promise<Response>;
};
const SessionContext = createContext<SessionContextValue | null>(null);
let accessToken: string | null = null;
// Refresh tokens rotate on every successful refresh. Share one in-flight refresh
// across concurrent API requests so parallel 401 responses cannot race and
// trigger refresh-token reuse detection.
let refreshInFlight: Promise<void> | null = null;

async function rawRequest(path: string, init: RequestInit = {}, token?: string | null) {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !isFormData && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, {
    ...init, headers, credentials: "include", cache: "no-store",
  });
}

export function StaffSessionProvider({ children }: { children: React.ReactNode }) {
  const [currentToken, setCurrentToken] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [ready, setReady] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  const acceptToken = useCallback((token: string) => {
    accessToken = token;
    setCurrentToken(token);
  }, []);

  const loadProfile = useCallback(async (token: string) => {
    const response = await rawRequest("/api/v1/staff-auth/me", {}, token);
    if (!response.ok) throw new Error("Your staff session is no longer valid.");
    const payload = await response.json() as { staff: StaffProfile };
    setStaff(payload.staff);
  }, []);

  const refresh = useCallback(async () => {
    if (!refreshInFlight) {
      refreshInFlight = (async () => {
        const response = await rawRequest("/api/v1/staff-auth/refresh", { method: "POST" });
        if (!response.ok) throw new Error("Staff session expired");
        const payload = await response.json() as { accessToken: string };
        if (!payload.accessToken) throw new Error("Refresh response did not contain an access token");
        acceptToken(payload.accessToken);
        await loadProfile(payload.accessToken);
      })().finally(() => {
        refreshInFlight = null;
      });
    }
    await refreshInFlight;
  }, [acceptToken, loadProfile]);

  useEffect(() => {
    let active = true;
    (async () => {
      try { await refresh(); }
      catch { accessToken = null; if (active) { setCurrentToken(null); setStaff(null); } }
      finally { if (active) setReady(true); }
    })();
    return () => { active = false; };
  }, [refresh]);

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await rawRequest("/api/v1/staff-auth/login", {
      method: "POST", body: JSON.stringify({ email, password }),
    });
    const payload = await response.json().catch(() => ({})) as { accessToken?: string; message?: string };
    if (!response.ok || !payload.accessToken) throw new Error(payload.message || "Unable to sign in. Check your details and try again.");
    acceptToken(payload.accessToken);
    await loadProfile(payload.accessToken);
  }, [acceptToken, loadProfile]);

  const signOut = useCallback(async () => {
    try { await rawRequest("/api/v1/staff-auth/logout", { method: "POST" }); }
    finally {
      accessToken = null; setCurrentToken(null); setStaff(null);
      router.replace("/login");
    }
  }, [router]);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    let response = await rawRequest(path, init, accessToken);
    if (response.status === 401) {
      try {
        await refresh();
        response = await rawRequest(path, init, accessToken);
      } catch {
        accessToken = null; setCurrentToken(null); setStaff(null);
        if (!["/login", "/forgot-password", "/reset-password"].includes(pathname)) router.replace("/login");
      }
    }
    return response;
  }, [pathname, refresh, router]);

  useEffect(() => {
    if (!ready) return;
    const publicPage = ["/login", "/forgot-password", "/reset-password", "/staff/accept-invitation"].includes(pathname);
    if (!staff && !publicPage) router.replace("/login");
    if (staff && pathname === "/login") router.replace("/");
  }, [ready, staff, pathname, router]);

  const value = useMemo(() => ({ accessToken: currentToken, staff, ready, signIn, signOut, request }), [currentToken, staff, ready, signIn, signOut, request]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useStaffSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useStaffSession must be used inside StaffSessionProvider");
  return value;
}

export async function staffApiRequest(path: string, init: RequestInit = {}) {
  return rawRequest(path, init, accessToken);
}
