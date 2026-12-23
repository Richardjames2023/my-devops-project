"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";

type DriverLiveMapProps = {
  latitude: number;
  longitude: number;
  occurredAt: string;
  accuracyM?: number;
};

type GoogleMapsApi = {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => {
    setCenter: (center: { lat: number; lng: number }) => void;
  };
  Marker: new (options: Record<string, unknown>) => {
    setPosition: (position: { lat: number; lng: number }) => void;
  };
};

declare global {
  interface Window {
    google?: { maps?: GoogleMapsApi };
  }
}

const STALE_AFTER_MS = 60_000;
const OFFLINE_AFTER_MS = 5 * 60_000;

export default function DriverLiveMap({ latitude, longitude, occurredAt, accuracyM }: DriverLiveMapProps) {
  const mapElement = useRef<HTMLDivElement>(null);
  const map = useRef<InstanceType<GoogleMapsApi["Map"]> | null>(null);
  const marker = useRef<InstanceType<GoogleMapsApi["Marker"]> | null>(null);
  const [mapsLoaded, setMapsLoaded] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  // Keep Google Maps disabled until the project has an active billing account.
  // Set NEXT_PUBLIC_GOOGLE_MAPS_ENABLED=true after billing and key restrictions are verified.
  const mapsEnabled = process.env.NEXT_PUBLIC_GOOGLE_MAPS_ENABLED === "true" && Boolean(apiKey);
  const timestamp = new Date(occurredAt).getTime();
  const ageMs = Number.isFinite(timestamp) ? Math.max(0, now - timestamp) : Number.POSITIVE_INFINITY;
  const offline = ageMs > OFFLINE_AFTER_MS;
  const stale = ageMs > STALE_AFTER_MS;
  const mapsUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;
  const updatedAt = Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp))
    : "Unknown";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const maps = window.google?.maps;
    if (!mapsLoaded || !mapElement.current || !maps) return;
    const position = { lat: latitude, lng: longitude };
    if (!map.current) {
      map.current = new maps.Map(mapElement.current, {
        center: position,
        zoom: 16,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        clickableIcons: false,
      });
      marker.current = new maps.Marker({ map: map.current, position, title: "Delivery driver" });
    } else {
      map.current.setCenter(position);
      marker.current?.setPosition(position);
    }
  }, [latitude, longitude, mapsLoaded]);

  const statusColor = offline ? "#b42318" : stale ? "#9a5b08" : "#176b45";
  const statusText = offline ? "Location unavailable · last position shown" : stale ? "Location delayed · waiting for a fresh update" : "Driver location is updating";

  return (
    <section aria-label="Driver location" style={{ marginTop: 14, padding: 14, background: "#eef8f2", border: "1px solid #d7eee0", borderRadius: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong style={{ color: "#176b45", fontSize: 13 }}>Latest driver location</strong>
        <span role="status" style={{ color: statusColor, fontSize: 12, fontWeight: 700 }}>{statusText}</span>
      </div>
      <p style={{ color: "#344054", fontSize: 13, margin: "8px 0 3px", fontWeight: 600 }}>
        {latitude.toFixed(5)}, {longitude.toFixed(5)}
        {typeof accuracyM === "number" && Number.isFinite(accuracyM) ? ` · ±${Math.round(accuracyM)} m accuracy` : ""}
      </p>
      <p style={{ color: "#667085", fontSize: 12, margin: "0 0 10px" }}>Last update: {updatedAt}</p>

      {mapsEnabled ? (
        <>
          <Script
            src={`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey!)}&v=weekly`}
            strategy="afterInteractive"
            onLoad={() => setMapsLoaded(true)}
            onError={() => setMapFailed(true)}
          />
          {!mapFailed ? (
            <div ref={mapElement} aria-label="Live delivery driver map" style={{ width: "100%", height: 280, borderRadius: 9, overflow: "hidden", background: "#e8edf2" }} />
          ) : (
            <p role="status" style={{ color: "#8a5a13", fontSize: 12, margin: "8px 0" }}>The embedded map is temporarily unavailable. Your driver&apos;s coordinates are still available.</p>
          )}
        </>
      ) : (
        <div style={{ padding: "15px 12px", borderRadius: 9, background: "#f8fafc", border: "1px dashed #cbd5e1" }}>
          <p style={{ color: "#475467", fontSize: 13, margin: 0 }}>Interactive map is waiting for Google Cloud billing activation. Live GPS tracking remains available.</p>
        </div>
      )}

      <a href={mapsUrl} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", marginTop: 10, color: "#176b45", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>
        View this location in Google Maps ↗
      </a>
    </section>
  );
}
