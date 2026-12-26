"use client";

import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
} from "axios";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:5000/api/v1")
).replace(/\/+$/, "");

type ApiErrorPayload = {
  message?: string;
  code?: string;
  errors?: unknown;
};

export class ApiError extends Error {
  readonly status: number;
  readonly details: unknown;
  readonly code?: string;

  constructor(message: string, status: number, details?: unknown, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

// One Axios instance owns API transport configuration for the storefront.
// Access tokens deliberately remain in memory; never persist bearer or refresh
// tokens in localStorage/sessionStorage.
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { Accept: "application/json" },
});

let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function setAuthTokens(tokens: { accessToken: string }): void {
  accessToken = tokens.accessToken;
  if (typeof window !== "undefined") window.dispatchEvent(new Event("customer-auth-changed"));
}

export function clearAuthTokens(): void {
  const hadSession = accessToken !== null;
  accessToken = null;
  if (hadSession && typeof window !== "undefined") window.dispatchEvent(new Event("customer-auth-changed"));
}

export function hasAuthSession(): boolean {
  return accessToken !== null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

type ApiRequestOptions = {
  method?: string;
  headers?: HeadersInit;
  body?: unknown;
  authenticated?: boolean;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
  _retry?: boolean;
};

function toHeaderRecord(input?: HeadersInit): Record<string, string> {
  const result: Record<string, string> = {};
  new Headers(input).forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

function getErrorPayload(error: AxiosError): unknown {
  return error.response?.data;
}

async function refreshCustomerSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const response = await apiClient.post<{ accessToken: string }>(
        "/auth/refresh",
        undefined,
        { withCredentials: true, headers: { Accept: "application/json" } },
      );
      if (!response.data?.accessToken) return false;
      setAccessToken(response.data.accessToken);
      return true;
    } catch {
      clearAuthTokens();
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function restoreAuthSession(): Promise<boolean> {
  if (accessToken) return true;
  return refreshCustomerSession();
}

export async function apiRequest<T>(
  path: `/${string}`,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    body,
    authenticated = false,
    credentials = "same-origin",
    headers: suppliedHeaders,
    method = "GET",
    signal,
    _retry = false,
  } = options;

  if (!API_BASE_URL) {
    throw new ApiError(
      "The API base URL is not configured for this environment.",
      500,
    );
  }

  if (authenticated && !accessToken) {
    const restored = await refreshCustomerSession();
    if (!restored) throw new ApiError("Your session has expired. Please sign in again.", 401);
  }

  const headers = toHeaderRecord(suppliedHeaders);
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  if (isFormData) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === "content-type") delete headers[key];
    }
  } else if (body !== undefined && !Object.keys(headers).some(
    (key) => key.toLowerCase() === "content-type",
  )) {
    headers["Content-Type"] = "application/json";
  }

  if (authenticated && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let response: AxiosResponse<T>;
  try {
    response = await apiClient.request<T>({
      url: path,
      method,
      headers,
      data: body,
      withCredentials: credentials === "include",
      signal,
    } satisfies AxiosRequestConfig);
  } catch (error) {
    if (!axios.isAxiosError(error)) throw error;

    if (authenticated && error.response?.status === 401 && !_retry) {
      const restored = await refreshCustomerSession();
      if (restored) return apiRequest<T>(path, { ...options, _retry: true });
      clearAuthTokens();
    }

    // Preserve network/cancellation errors instead of disguising them as HTTP errors.
    if (!error.response) throw error;

    const payload = getErrorPayload(error);
    const errorPayload =
      typeof payload === "object" && payload !== null
        ? (payload as ApiErrorPayload)
        : undefined;
    const message =
      errorPayload?.message ??
      (typeof payload === "string" && payload.length > 0
        ? payload
        : "The request could not be completed.");

    throw new ApiError(
      message,
      error.response.status,
      errorPayload?.errors ?? payload,
      errorPayload?.code,
    );
  }

  if (response.status === 204) return undefined as T;

  const contentType = String(response.headers["content-type"] ?? "");
  if (
    contentType.includes("application/json") &&
    typeof response.data === "string" &&
    response.data.length > 0
  ) {
    throw new ApiError(
      "The server returned an invalid JSON response.",
      502,
      response.data,
    );
  }

  return response.data;
}

export function getApiOrigin(): string {
  if (!API_BASE_URL) {
    throw new ApiError("The API base URL is not configured for this environment.", 500);
  }
  return new URL(API_BASE_URL).origin;
}
