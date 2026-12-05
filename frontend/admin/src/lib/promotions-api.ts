"use client";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\/$/, "");
const ACCESS_TOKEN_KEY = "clickclickbuy_staff_access_token";
const REFRESH_TOKEN_KEY = "clickclickbuy_staff_refresh_token";

export type StaffSession = {
  accessToken: string;
  refreshToken: string;
  staff: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    roles: string[];
    permissions: string[];
  };
};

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

type ApiEnvelope<T> = { message?: string; [key: string]: unknown } & T;

function readTokens() {
  if (typeof window === "undefined") return { accessToken: null, refreshToken: null };
  return {
    accessToken: window.sessionStorage.getItem(ACCESS_TOKEN_KEY),
    refreshToken: window.sessionStorage.getItem(REFRESH_TOKEN_KEY),
  };
}

export function saveStaffSession(session: Pick<StaffSession, "accessToken" | "refreshToken">) {
  window.sessionStorage.setItem(ACCESS_TOKEN_KEY, session.accessToken);
  window.sessionStorage.setItem(REFRESH_TOKEN_KEY, session.refreshToken);
}

export function clearStaffSession() {
  window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) {
    throw new Error(payload.message || payload.error || `Request failed (${response.status})`);
  }
  return payload as T;
}

export async function staffLogin(email: string, password: string): Promise<StaffSession> {
  const response = await fetch(`${API_BASE_URL}/api/v1/staff-auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const session = await parseResponse<StaffSession>(response);
  saveStaffSession(session);
  return session;
}

async function refreshAccessToken(): Promise<string> {
  const { refreshToken } = readTokens();
  if (!refreshToken) throw new Error("Your staff session has expired. Please sign in again.");
  const response = await fetch(`${API_BASE_URL}/api/v1/staff-auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  const tokens = await parseResponse<{ accessToken: string; refreshToken: string }>(response);
  saveStaffSession(tokens);
  return tokens.accessToken;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const tokens = readTokens();
  if (!tokens.accessToken) throw new Error("Please sign in with your staff account to continue.");

  const send = (accessToken: string) => fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
      Authorization: `Bearer ${accessToken}`,
    },
  });

  let response = await send(tokens.accessToken);
  if (response.status === 401) {
    try {
      response = await send(await refreshAccessToken());
    } catch (error) {
      clearStaffSession();
      throw error;
    }
  }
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
