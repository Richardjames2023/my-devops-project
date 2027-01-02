"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";

type DeliveryTrackingPlugin = {
  start(options: { deliveryId: string; token: string; apiBaseUrl: string; orderReference: string; deliveryStatus: string }): Promise<{ started: boolean; locationUpdatesRegistered?: boolean }>;
  updateNotification(options: { orderReference: string; deliveryStatus: string }): Promise<{ updated: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  isRunning(): Promise<{ running: boolean }>;
};

const NativeDeliveryTracking = registerPlugin<DeliveryTrackingPlugin>("DeliveryTracking");

export function isNativeDeliveryAgentApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function startNativeDeliveryTracking(deliveryId: string, token: string, display: { orderReference: string; deliveryStatus: string }): Promise<void> {
  const apiBaseUrl = (process.env.NEXT_PUBLIC_DELIVERY_TRACKING_API_URL || "").trim().replace(/\/$/, "");
  if (!apiBaseUrl.startsWith("https://")) {
    throw new Error("Native background tracking requires NEXT_PUBLIC_DELIVERY_TRACKING_API_URL to be configured with an HTTPS URL.");
  }
  const result = await NativeDeliveryTracking.start({ deliveryId, token, apiBaseUrl, ...display });
  if (!result.started || result.locationUpdatesRegistered !== true) {
    throw new Error("Android did not confirm that GPS location updates were registered.");
  }
}

export async function updateNativeDeliveryTrackingNotification(display: { orderReference: string; deliveryStatus: string }): Promise<void> {
  if (!isNativeDeliveryAgentApp()) return;
  await NativeDeliveryTracking.updateNotification(display);
}

export async function stopNativeDeliveryTracking(): Promise<void> {
  if (isNativeDeliveryAgentApp()) await NativeDeliveryTracking.stop();
}
