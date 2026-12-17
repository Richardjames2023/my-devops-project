"use client";

import { apiRequest, restoreAuthSession } from "@/lib/api/client";

export type WishlistProductSummary = {
  id: string;
  name: string;
  slug: string;
  basePrice: string;
  image: { url: string; altText: string | null } | null;
  isAvailable: boolean;
  variants: Array<{
    id: string;
    name: string;
    price: string;
    isAvailable: boolean;
    availableQuantity?: number;
  }>;
};

export type WishlistResponse = {
  wishlist: {
    items: Array<{ id: string; addedAt: string; product: WishlistProductSummary }>;
    itemCount: number;
  };
};

let wishlistCache: WishlistResponse | null = null;
let wishlistPromise: Promise<WishlistResponse> | null = null;

export function invalidateWishlistCache(): void { wishlistCache = null; wishlistPromise = null; }

export async function loadWishlist(): Promise<WishlistResponse> {
  if (wishlistCache) return wishlistCache;
  if (wishlistPromise) return wishlistPromise;
  wishlistPromise = (async () => {
  if (!(await restoreAuthSession())) {
    throw new Error("Sign in to view your saved items.");
  }
  const result = await apiRequest<WishlistResponse>("/wishlist", { authenticated: true });
  wishlistCache = result;
  return result;
  })();
  try { return await wishlistPromise; } finally { wishlistPromise = null; }
}

export async function addToWishlist(productId: string): Promise<WishlistResponse> {
  const result = await apiRequest<WishlistResponse>("/wishlist", {
    method: "POST",
    authenticated: true,
    body: { productId },
  });
  wishlistCache = result;
  return result;
}

export async function removeFromWishlist(productId: string): Promise<WishlistResponse> {
  const result = await apiRequest<WishlistResponse>(`/wishlist/${productId}`, {
    method: "DELETE",
    authenticated: true,
  });
  wishlistCache = result;
  return result;
}
