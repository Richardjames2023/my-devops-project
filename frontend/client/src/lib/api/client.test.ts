import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  apiClient,
  apiRequest,
  clearAuthTokens,
  getAccessToken,
  setAccessToken,
  restoreAuthSession,
} from "./client";

describe("central Axios API client", () => {
  let requestConfig: InternalAxiosRequestConfig | undefined;
  let responseData: unknown;
  let responseStatus: number;
  let responseHeaders: Record<string, string>;
  let adapterError: ((config: InternalAxiosRequestConfig) => Error) | undefined;

  beforeEach(() => {
    clearAuthTokens();
    requestConfig = undefined;
    responseData = { success: true };
    responseStatus = 200;
    responseHeaders = { "content-type": "application/json" };
    adapterError = undefined;

    apiClient.defaults.adapter = async (config) => {
      requestConfig = config;
      if (adapterError) throw adapterError(config);
      return {
        data: responseData,
        status: responseStatus,
        statusText: "OK",
        headers: AxiosHeaders.from(responseHeaders),
        config,
      } satisfies AxiosResponse;
    };
  });

  afterEach(() => {
    clearAuthTokens();
  });

  it("stores and retrieves the in-memory access token", () => {
    setAccessToken("test-access-token");
    expect(getAccessToken()).toBe("test-access-token");
  });

  it("restores an access token through the HttpOnly refresh cookie", async () => {
    responseData = { accessToken: "restored-access-token" };
    await expect(restoreAuthSession()).resolves.toBe(true);
    expect(getAccessToken()).toBe("restored-access-token");
    expect(requestConfig?.url).toBe("/auth/refresh");
    expect(requestConfig?.withCredentials).toBe(true);
  });

  it("rejects authenticated requests when no access token exists", async () => {
    await expect(apiRequest("/customer", { authenticated: true })).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
    });
    expect(requestConfig?.url).toBe("/auth/refresh");
  });

  it("adds a bearer token to authenticated requests", async () => {
    setAccessToken("test-access-token");
    await apiRequest("/customer", { authenticated: true });
    expect(requestConfig?.headers.get("Authorization")).toBe("Bearer test-access-token");
  });

  it("does not add authorization to unauthenticated requests", async () => {
    await apiRequest("/products");
    expect(requestConfig?.headers.has("Authorization")).toBe(false);
  });

  it("uses same-origin credentials by default", async () => {
    await apiRequest("/products");
    expect(requestConfig?.withCredentials).toBe(false);
  });

  it("supports cross-origin guest cookie requests", async () => {
    await apiRequest("/guest-cart", { credentials: "include" });
    expect(requestConfig?.withCredentials).toBe(true);
  });

  it("serializes JSON request bodies and sets content type", async () => {
    const body = { productVariantId: "variant-1", quantity: 2 };
    await apiRequest("/cart/items", { method: "POST", body });
    expect(requestConfig?.data).toBe(JSON.stringify(body));
    expect(requestConfig?.headers.get("Content-Type")).toContain("application/json");
  });

  it("sends FormData without forcing a JSON content type", async () => {
    const formData = new FormData();
    formData.append("image", new Blob(["image-bytes"]), "image.png");
    await apiRequest("/products/images", {
      method: "POST",
      body: formData,
      headers: { "Content-Type": "application/json" },
    });
    expect(requestConfig?.data).toBe(formData);
    expect(requestConfig?.headers.getContentType()).not.toContain("application/json");
  });

  it("returns parsed JSON responses", async () => {
    responseData = { id: "product-1" };
    await expect(apiRequest("/products")).resolves.toEqual({ id: "product-1" });
  });

  it("returns undefined for 204 responses", async () => {
    responseStatus = 204;
    responseData = "";
    await expect(apiRequest("/cart")).resolves.toBeUndefined();
  });

  it("preserves backend error messages, details and codes", async () => {
    adapterError = (config) => new AxiosError(
      "Request failed",
      AxiosError.ERR_BAD_REQUEST,
      config,
      undefined,
      {
        data: {
          message: "Invalid checkout request",
          code: "CHECKOUT_INVALID",
          errors: [{ field: "shippingAddress", message: "Required" }],
        },
        status: 400,
        statusText: "Bad Request",
        headers: new AxiosHeaders({ "content-type": "application/json" }),
        config,
      },
    );

    await expect(apiRequest("/orders", { method: "POST", body: {} })).rejects.toMatchObject({
      name: "ApiError",
      message: "Invalid checkout request",
      status: 400,
      details: [{ field: "shippingAddress", message: "Required" }],
      code: "CHECKOUT_INVALID",
    });
  });

  it("handles non-JSON HTTP error responses", async () => {
    adapterError = (config) => new AxiosError(
      "Request failed",
      AxiosError.ERR_BAD_RESPONSE,
      config,
      undefined,
      {
        data: "Service unavailable",
        status: 503,
        statusText: "Service Unavailable",
        headers: new AxiosHeaders({ "content-type": "text/plain" }),
        config,
      },
    );

    await expect(apiRequest("/products")).rejects.toMatchObject({
      name: "ApiError",
      message: "Service unavailable",
      status: 503,
    });
  });

  it("reports malformed JSON on successful JSON responses", async () => {
    responseData = "{invalid-json";
    await expect(apiRequest("/products")).rejects.toMatchObject({
      name: "ApiError",
      status: 502,
      message: "The server returned an invalid JSON response.",
    });
  });

  it("propagates network failures", async () => {
    adapterError = () => new AxiosError("Network Error", AxiosError.ERR_NETWORK);
    await expect(apiRequest("/products")).rejects.toThrow("Network Error");
  });

  it("uses the single shared Axios instance", async () => {
    await apiRequest("/products");
    expect(apiClient.defaults.adapter).toBeDefined();
    expect(requestConfig?.url).toBe("/products");
  });
});
