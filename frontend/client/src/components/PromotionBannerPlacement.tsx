"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { apiRequest } from "@/lib/api/client";

type PlacementBanner = {
  imageUrl: string;
  mobileImageUrl?: string | null;
  altText?: string | null;
  targetUrl?: string | null;
  eyebrow?: string | null;
  headline?: string | null;
  description?: string | null;
  badge?: { text: string } | null;
  primaryCta?: { label: string; url: string } | null;
  secondaryCta?: { label: string; url: string } | null;
};

type PublicBannerResponse = {
  banners: { top?: PlacementBanner | null; bottom?: PlacementBanner | null };
};

export default function PromotionBannerPlacement({ position }: { position: "top" | "bottom" }) {
  const [banner, setBanner] = useState<PlacementBanner | null>(null);

  useEffect(() => {
    let active = true;

    async function loadBanner() {
      try {
        const response = await apiRequest<PublicBannerResponse>("/promotions/banners/public");
        if (active) setBanner(response.banners?.[position] ?? null);
      } catch {
        if (active) setBanner(null);
      }
    }

    void loadBanner();
    return () => { active = false; };
  }, [position]);

  if (!banner?.imageUrl) return null;

  const href = banner.primaryCta?.url || banner.targetUrl || banner.secondaryCta?.url;
  const content = (
    <div className="promotion-placement__inner">
      <Image
        src={banner.imageUrl}
        alt={banner.altText || banner.headline || "ClickClickBuy promotion"}
        fill
        unoptimized
        sizes="(max-width: 768px) 100vw, 1400px"
        className="promotion-placement__image"
      />
      <div className="promotion-placement__wash" />
      <div className="promotion-placement__content">
        {banner.badge?.text ? <span className="promotion-placement__badge">{banner.badge.text}</span> : null}
        {banner.eyebrow ? <span className="promotion-placement__eyebrow">{banner.eyebrow}</span> : null}
        {banner.headline ? <h2 className="promotion-placement__title">{banner.headline}</h2> : null}
        {banner.description ? <p className="promotion-placement__description">{banner.description}</p> : null}
        {banner.primaryCta ? <span className="promotion-placement__cta">{banner.primaryCta.label}<ArrowUpRight size={17} aria-hidden="true"/></span> : null}
      </div>
    </div>
  );

  return (
    <section className={`promotion-placement promotion-placement--${position}`} aria-label={banner.headline || "Storefront promotion"}>
      {href ? <Link href={href} className="promotion-placement__link">{content}</Link> : content}
    </section>
  );
}
