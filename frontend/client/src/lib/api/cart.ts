"use client";

import { apiRequest, restoreAuthSession } from "@/lib/api/client";

export type ServerCartItem = {
  id: string;
  productVariantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantName: string;
  sku: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  availableStock: number;
  isAvailable: boolean;
};
export type ServerCart = {
  id: string;
  items: ServerCartItem[];
  itemCount: number;
  subtotal: number;
  currency: "NGN";
  updatedAt: string;
};
type CartResponse = { cart: ServerCart };

let guestSessionPromise: Promise<void> | null = null;
let isCustomerSession = false;

async function ensureGuestSession(): Promise<void> {
  if (guestSessionPromise) return guestSessionPromise;
  guestSessionPromise = (async () => {
    const status = await apiRequest<{ guestSession: { expiresAt: string } | null }>("/guest-session/status", { credentials: "include" });
    if (!status.guestSession) {
      await apiRequest("/guest-session", { method: "POST", credentials: "include" });
    }
  })().finally(() => { guestSessionPromise = null; });
  return guestSessionPromise;
}

export async function fetchServerCart(): Promise<ServerCart> {
  isCustomerSession = await restoreAuthSession();
  if (isCustomerSession) {
    return (await apiRequest<CartResponse>("/cart", { authenticated: true })).cart;
  }
  await ensureGuestSession();
  return (await apiRequest<CartResponse>("/guest-cart", { credentials: "include" })).cart;
}

export async function addServerCartItem(productVariantId: string, quantity: number): Promise<ServerCart> {
  isCustomerSession = await restoreAuthSession();
  if (isCustomerSession) {
    return (await apiRequest<CartResponse>("/cart/items", { method: "POST", authenticated: true, body: { productVariantId, quantity } })).cart;
  }
  await ensureGuestSession();
  return (await apiRequest<CartResponse>("/guest-cart/items", { method: "POST", credentials: "include", body: { productVariantId, quantity } })).cart;
}

export async function updateServerCartItem(itemId: string, quantity: number): Promise<ServerCart> {
  isCustomerSession = await restoreAuthSession();
  if (isCustomerSession) {
    return (await apiRequest<CartResponse>(`/cart/items/${itemId}`, { method: "PATCH", authenticated: true, body: { quantity } })).cart;
  }
  await ensureGuestSession();
  return (await apiRequest<CartResponse>(`/guest-cart/items/${itemId}`, { method: "PATCH", credentials: "include", body: { quantity } })).cart;
}

export async function removeServerCartItem(itemId: string): Promise<ServerCart> {
  isCustomerSession = await restoreAuthSession();
  if (isCustomerSession) {
    return (await apiRequest<CartResponse>(`/cart/items/${itemId}`, { method: "DELETE", authenticated: true })).cart;
  }
  await ensureGuestSession();
  return (await apiRequest<CartResponse>(`/guest-cart/items/${itemId}`, { method: "DELETE", credentials: "include" })).cart;
}

export async function clearServerCart(): Promise<ServerCart> {
  isCustomerSession = await restoreAuthSession();
  if (isCustomerSession) {
    return (await apiRequest<CartResponse>("/cart", { method: "DELETE", authenticated: true })).cart;
  }
  await ensureGuestSession();
  return (await apiRequest<CartResponse>("/guest-cart", { method: "DELETE", credentials: "include" })).cart;
}
