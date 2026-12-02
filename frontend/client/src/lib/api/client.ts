"use client";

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

  constructor(
    message: string,
    status: number,
    details?: unknown,
    code?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

// Access tokens deliberately remain in browser memory. Do not persist bearer or
// refresh tokens in localStorage/sessionStorage. A server-side session/BFF is
// the next auth integration step for securely retaining refresh tokens.
let accessToken: string | null = null;
let refreshToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function setAuthTokens(tokens: { accessToken: string; refreshToken: string }): void {
  accessToken = tokens.accessToken;
  refreshToken = tokens.refreshToken;
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

export function clearAuthTokens(): void {
  accessToken = null;
  refreshToken = null;
}

export function hasAuthSession(): boolean {
  return accessToken !== null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

type ApiRequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  authenticated?: boolean;
};

export async function apiRequest<T>(
  path: `/${string}`,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    body,
    authenticated = false,
    credentials = "same-origin",
    headers: suppliedHeaders,
    ...requestOptions
  } = options;
  const headers = new Headers(suppliedHeaders);

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (isFormData) {
    headers.delete("Content-Type");
  } else if (body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (authenticated) {
    if (!accessToken) {
      throw new ApiError("Your session has expired. Please sign in again.", 401);
    }
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  if (!API_BASE_URL) {
    throw new ApiError(
      "The API base URL is not configured for this environment.",
      500,
    );
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...requestOptions,
    headers,
    credentials,
    ...(body === undefined
      ? {}
      : { body: isFormData ? body : JSON.stringify(body) }),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  const responseText = await response.text();
  let payload: unknown = responseText;

  if (contentType.includes("application/json") && responseText.length > 0) {
    try {
      payload = JSON.parse(responseText) as unknown;
    } catch {
      if (response.ok) {
        throw new ApiError(
          "The server returned an invalid JSON response.",
          502,
          responseText,
        );
      }
    }
  }

  if (!response.ok) {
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
      response.status,
      errorPayload?.errors ?? payload,
      errorPayload?.code,
    );
  }

  return payload as T;
}

export function getApiOrigin(): string {
  if (!API_BASE_URL) throw new ApiError("The API base URL is not configured for this environment.", 500);
  return new URL(API_BASE_URL).origin;
}
