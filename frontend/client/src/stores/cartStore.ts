"use client";

import { create } from "zustand";
import type { CartItemType, CartStoreActionsType, CartStoreStateType } from "@/types";
import {
  addServerCartItem,
  fetchServerCart,
  removeServerCartItem,
  updateServerCartItem,
  clearServerCart,
  type ServerCart,
} from "@/lib/api/cart";

type Store = CartStoreStateType & CartStoreActionsType;

function mapServerCart(cart: ServerCart): CartItemType[] {
  return cart.items.map((item) => {
    const images: Record<string, string> = item.image ? { default: item.image } : {};
    return {
      id: item.productId,
      slug: item.productSlug,
      cartItemId: item.id,
      productVariantId: item.productVariantId,
      sku: item.sku,
      name: item.productName,
      brand: "",
      categoryName: "",
      categorySlug: "",
      shortDescription: item.variantName,
      description: item.variantName,
      price: item.unitPrice,
      sizes: [],
      colors: [],
      tags: [],
      stockStatus: item.availableStock <= 0 ? "out-of-stock" : item.availableStock <= 5 ? "low-stock" : "in-stock",
      availableQuantity: item.availableStock,
      images,
      quantity: item.quantity,
      selectedSize: "",
      selectedColor: "default",
    };
  });
}

let loadPromise: Promise<void> | null = null;
let authListenerRegistered = false;
const useCartStore = create<Store>((set, get) => {
  if (typeof window !== "undefined" && !authListenerRegistered) {
    window.addEventListener("customer-auth-changed", () => { void get().loadCart(); });
    authListenerRegistered = true;
  }
  const apply = (cart: ServerCart) => set({ cart: mapServerCart(cart), hasHydrated: true, isLoading: false });
  return {
    cart: [],
    hasHydrated: false,
    isLoading: false,
    loadCart: async () => {
      if (loadPromise) return loadPromise;
      loadPromise = (async () => {
        set({ isLoading: true });
        try { apply(await fetchServerCart()); }
        catch { set({ hasHydrated: true, isLoading: false }); }
      })().finally(() => { loadPromise = null; });
      return loadPromise;
    },
    addToCart: async (product) => {
      if (!product.productVariantId) throw new Error("This product has no purchasable variant.");
      set({ isLoading: true });
      try { apply(await addServerCartItem(product.productVariantId, product.quantity)); }
      finally { set({ isLoading: false }); }
    },
    updateQuantity: async (product, quantity) => {
      if (!product.cartItemId) return;
      if (quantity < 1) return get().removeFromCart(product);
      set({ isLoading: true });
      try { apply(await updateServerCartItem(product.cartItemId, quantity)); }
      finally { set({ isLoading: false }); }
    },
    removeFromCart: async (product) => {
      if (!product.cartItemId) return;
      set({ isLoading: true });
      try { apply(await removeServerCartItem(product.cartItemId)); }
      finally { set({ isLoading: false }); }
    },
    clearCart: async () => {
      set({ isLoading: true });
      try { apply(await clearServerCart()); }
      finally { set({ isLoading: false }); }
    },
  };
});

export default useCartStore;
