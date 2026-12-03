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

export async function loadWishlist(): Promise<WishlistResponse> {
  if (!(await restoreAuthSession())) {
    throw new Error("Sign in to view your saved items.");
  }
  return apiRequest<WishlistResponse>("/wishlist", { authenticated: true });
}

export async function addToWishlist(productId: string): Promise<WishlistResponse> {
  return apiRequest<WishlistResponse>("/wishlist", {
    method: "POST",
    authenticated: true,
    body: { productId },
  });
}

export async function removeFromWishlist(productId: string): Promise<WishlistResponse> {
  return apiRequest<WishlistResponse>(`/wishlist/${productId}`, {
    method: "DELETE",
    authenticated: true,
  });
}
