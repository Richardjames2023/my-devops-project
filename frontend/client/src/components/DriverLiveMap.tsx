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
    setMap: (map: unknown) => void;
  };
};
declare global {
  interface Window { google?: { maps?: GoogleMapsApi }; }
}

const STALE_AFTER_MS = 60_000;

export default function DriverLiveMap({ latitude, longitude, occurredAt, accuracyM }: DriverLiveMapProps) {
  const mapElement = useRef<HTMLDivElement>(null);
  const map = useRef<InstanceType<GoogleMapsApi["Map"]> | null>(null);
  const marker = useRef<InstanceType<GoogleMapsApi["Marker"]> | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [now, setNow] = useState(Date.now());
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const timestamp = new Date(occurredAt).getTime();
  const stale = !Number.isFinite(timestamp) || now - timestamp > STALE_AFTER_MS;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const maps = window.google?.maps;
    if (!mapElement.current || !maps) return;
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
    setMapReady(true);
  }, [latitude, longitude, mapReady]);

  if (!apiKey) {
    return <p role="status" style={{ color: "#8a5a13", fontSize: 13 }}>The Google Maps key is not configured. Location coordinates are still available below.</p>;
  }

  return (
    <div style={{ marginTop: 14 }}>
      <Script
        src={`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`}
        strategy="afterInteractive"
        onLoad={() => setMapReady(false)}
      />
      <div ref={mapElement} aria-label="Live delivery driver map" style={{ width: "100%", height: 280, borderRadius: 10, overflow: "hidden", background: "#eef2f6" }} />
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, marginTop: 8, fontSize: 12, color: stale ? "#9a5b08" : "#176b45" }}>
        <span>{stale ? "Location may be out of date" : "Driver location is updating"}{typeof accuracyM === "number" ? ` · ±${Math.round(accuracyM)} m accuracy` : ""}</span>
        <span>Updated {new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(occurredAt))}</span>
      </div>
    </div>
  );
}
