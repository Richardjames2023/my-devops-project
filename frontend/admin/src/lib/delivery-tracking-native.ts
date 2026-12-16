"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";

type DeliveryTrackingPlugin = {
  start(options: { deliveryId: string; token: string; apiBaseUrl: string }): Promise<{ started: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  isRunning(): Promise<{ running: boolean }>;
};

const NativeDeliveryTracking = registerPlugin<DeliveryTrackingPlugin>("DeliveryTracking");

export function isNativeDeliveryAgentApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function startNativeDeliveryTracking(deliveryId: string, token: string): Promise<void> {
  const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");
  if (!apiBaseUrl.startsWith("https://")) {
    throw new Error("Native background tracking requires a configured HTTPS API URL.");
  }
  await NativeDeliveryTracking.start({ deliveryId, token, apiBaseUrl });
}

export async function stopNativeDeliveryTracking(): Promise<void> {
  if (isNativeDeliveryAgentApp()) await NativeDeliveryTracking.stop();
}
