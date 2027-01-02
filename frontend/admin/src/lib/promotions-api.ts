"use client";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\/$/, "");
export type PromotionStatus = "DRAFT" | "SCHEDULED" | "ACTIVE" | "PAUSED" | "ENDED";
export type PromotionMethod = "AUTOMATIC" | "CODE";
export type PromotionDiscountType = "PERCENTAGE" | "FIXED_AMOUNT" | "FREE_DELIVERY";

export type Promotion = {
  id: string;
  name: string;
  description: string | null;
  applicationMethod: PromotionMethod;
  code: string | null;
  discountType: PromotionDiscountType;
  discountValue: string | number | null;
  maxDiscountAmount: string | number | null;
  minimumSubtotal: string | number;
  minimumQuantity: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  priority: number;
  isFeatured: boolean;
  storefrontPriority: number;
  isStackable: boolean;
  startsAt: string;
  endsAt: string;
  status: PromotionStatus;
  createdAt: string;
  updatedAt: string;
  productTargets?: { productId: string; product?: { id: string; name: string } }[];
  categoryTargets?: { categoryId: string; category?: { id: string; name: string } }[];
  _count?: { redemptions: number; productTargets?: number; categoryTargets?: number };
};

export type PromotionInput = {
  name: string;
  description?: string | null;
  applicationMethod: PromotionMethod;
  code?: string | null;
  discountType: PromotionDiscountType;
  discountValue?: string | null;
  maxDiscountAmount?: string | null;
  minimumSubtotal: string;
  minimumQuantity: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  priority: number;
  isFeatured: boolean;
  storefrontPriority: number;
  isStackable: boolean;
  startsAt: string;
  endsAt: string;
  status: PromotionStatus;
  productIds: string[];
  categoryIds: string[];
};

export type CatalogProduct = { id: string; name: string; categoryId: string; basePrice: string | number; isActive: boolean };
export type CatalogCategory = { id: string; name: string; isActive: boolean };

export type PromotionPreview = {
  subtotal: string | number;
  deliveryFee: string | number;
  discountAmount: string | number;
  deliveryDiscountAmount: string | number;
  payableDeliveryFee: string | number;
  totalAmount: string | number;
  items: { productId: string; productName: string; quantity: number; unitPrice: string | number; lineSubtotal: string | number; discountAmount: string | number; totalPrice: string | number }[];
  appliedPromotions: { id: string; name: string; applicationMethod: PromotionMethod; code: string | null; discountType: PromotionDiscountType; discountAmount: string | number; deliveryDiscountAmount: string | number; isStackable: boolean }[];
  note: string;
};

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) {
    throw new Error(payload.message || payload.error || `Request failed (${response.status})`);
  }
  return payload as T;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  return parseResponse<T>(response);
}

export function money(value: string | number | null | undefined): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function dateTimeLocal(value: string): string {
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
