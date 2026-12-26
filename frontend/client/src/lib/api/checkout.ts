"use client";

import { apiRequest, restoreAuthSession } from "@/lib/api/client";
import { fetchServerCart } from "@/lib/api/cart";
import type { ShippingFormInputs } from "@/types";

type CheckoutOrder = {
  id: string;
  orderNumber: string;
  totalAmount: string | number;
  currency: "NGN";
};
type CreateOrderResponse = { order: CheckoutOrder; guestAccessToken?: string };
type PaymentResponse = {
  payment: { id: string; reference: string; status: string };
  authorizationUrl: string | null;
  message?: string;
};
export type CheckoutRedirectState = {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  paymentReference: string;
  guestAccessToken: string | null;
};

export async function beginCheckout(
  details: ShippingFormInputs,
  couponCode?: string,
): Promise<{ authorizationUrl: string | null; message?: string }> {
  // Ensure the server-side cart and guest-session cookie are current.
  await fetchServerCart();
  const authenticated = await restoreAuthSession();
  const shippingAddress = {
    fullName: details.name.trim(),
    phone: details.phone.trim(),
    address: details.address.trim(),
    flatSuite: details.flatSuite?.trim() || undefined,
    area: details.area.trim(),
    city: details.city.trim(),
    state: details.state,
    postalCode: details.postalCode.trim(),
    nearestLandmark: details.landmark?.trim() || undefined,
    deliveryNote: details.deliveryNote?.trim() || undefined,
    deliverySpeed: details.deliverySpeed,
  };
  const orderBody = {
    shippingAddress,
    ...(couponCode?.trim() ? { couponCode: couponCode.trim() } : {}),
    ...(!authenticated ? { customerEmail: details.email.trim() } : {}),
  };
  const orderResponse = authenticated
    ? await apiRequest<CreateOrderResponse>("/orders", {
        method: "POST",
        authenticated: true,
        body: orderBody,
      })
    : await apiRequest<CreateOrderResponse>("/orders/guest", {
        method: "POST",
        credentials: "include",
        body: orderBody,
      });

  const guestAccessToken = orderResponse.guestAccessToken ?? null;
  if (!authenticated && !guestAccessToken) {
    throw new Error("The guest order access token was not returned. Contact support before retrying.");
  }

  // Keep the guest order credential in this tab before payment initialization;
  // order creation clears the server cart, so it must survive a gateway error.
  window.sessionStorage.setItem("ccb_checkout_pending", JSON.stringify({
    orderId: orderResponse.order.id,
    orderNumber: orderResponse.order.orderNumber,
    paymentId: "",
    paymentReference: "",
    guestAccessToken,
  } satisfies CheckoutRedirectState));

  const paymentResponse = authenticated
    ? await apiRequest<PaymentResponse>("/payments", {
        method: "POST",
        authenticated: true,
        body: { orderId: orderResponse.order.id, provider: "PAYSTACK" },
      })
    : await apiRequest<PaymentResponse>("/payments/guest", {
        method: "POST",
        credentials: "include",
        body: {
          orderId: orderResponse.order.id,
          provider: "PAYSTACK",
          guestAccessToken,
        },
      });

  const state: CheckoutRedirectState = {
    orderId: orderResponse.order.id,
    orderNumber: orderResponse.order.orderNumber,
    paymentId: paymentResponse.payment.id,
    paymentReference: paymentResponse.payment.reference,
    guestAccessToken,
  };
  window.sessionStorage.setItem("ccb_checkout_pending", JSON.stringify(state));

  return {
    authorizationUrl: paymentResponse.authorizationUrl,
    ...(paymentResponse.message ? { message: paymentResponse.message } : {}),
  };
}

export async function verifyCheckoutReturn(reference: string) {
  const cachedRaw = window.sessionStorage.getItem("ccb_checkout_confirmation");
  if (cachedRaw) {
    try {
      const cached = JSON.parse(cachedRaw) as { reference: string; orderId?: string; orderNumber: string; paymentStatus: string; reconciliationRequired: boolean; isGuest?: boolean; guestAccessToken?: string | null; totalAmount?: string; currency?: string };
      if (cached.reference === reference) {
        return {
          order: { orderNumber: cached.orderNumber, totalAmount: cached.totalAmount, currency: cached.currency },
          payment: { status: cached.paymentStatus },
          reconciliationRequired: cached.reconciliationRequired,
          isGuest: Boolean(cached.isGuest),
          orderId: cached.orderId,
        };
      }
    } catch {
      window.sessionStorage.removeItem("ccb_checkout_confirmation");
    }
  }
  const raw = window.sessionStorage.getItem("ccb_checkout_pending");
  if (!raw) throw new Error("We could not find this checkout session. Please contact support with your Paystack reference.");
  let state: CheckoutRedirectState;
  try {
    state = JSON.parse(raw) as CheckoutRedirectState;
  } catch {
    throw new Error("Your checkout session could not be read. Please contact support.");
  }
  if (!reference || reference !== state.paymentReference) {
    throw new Error("The payment reference does not match this checkout session.");
  }

  const response = state.guestAccessToken
    ? await apiRequest<{ payment: { status?: string }; order: Record<string, unknown>; reconciliationRequired?: boolean }>(
        `/payments/guest/${state.paymentId}/success`,
        {
          method: "POST",
          credentials: "include",
          body: { guestAccessToken: state.guestAccessToken },
        },
      )
    : await apiRequest<{ payment: { status?: string }; order: Record<string, unknown>; reconciliationRequired?: boolean }>(
        `/payments/${state.paymentId}/success`,
        { method: "POST", authenticated: true },
      );

  window.sessionStorage.setItem("ccb_checkout_confirmation", JSON.stringify({
    reference,
    orderNumber: String(response.order.orderNumber ?? state.orderNumber),
    totalAmount: String(response.order.totalAmount ?? ""),
    currency: String(response.order.currency ?? "NGN"),
    paymentStatus: response.payment.status ?? "UNKNOWN",
    reconciliationRequired: Boolean(response.reconciliationRequired),
    isGuest: Boolean(state.guestAccessToken),
    orderId: state.orderId,
    guestAccessToken: state.guestAccessToken,
  }));
  window.sessionStorage.removeItem("ccb_checkout_pending");
  return { ...response, isGuest: Boolean(state.guestAccessToken), orderId: state.orderId };
}
