"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RotateCcw, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/lib/api/client";

type StorefrontPromotion = {
  product: {
    id: string;
    name: string;
    slug: string;
    price: string;
    promotionalPrice: string;
    discountAmount: string;
    image: { url: string; altText: string | null } | null;
  };
};

type StorefrontPromotionsResponse = {
  promotions: StorefrontPromotion[];
};

type FeaturedCategory = { name: string; detail: string; image: string; href: string; };
const featuredCategories: FeaturedCategory[] = [
  { name: "Home & Living", detail: "Everyday essentials for your space", image: "https://images.unsplash.com/photo-1593085260707-5377ba37f868?w=160&auto=format&fit=crop&q=80", href: "/products?category=home-living" },
  { name: "Garden & Outdoor", detail: "Make more of your outdoor space", image: "https://images.unsplash.com/photo-1485955900006-10f4d324d411?w=160&auto=format&fit=crop&q=80", href: "/products?category=garden-outdoor" },
  { name: "Kitchen & Dining", detail: "Useful finds for everyday meals", image: "https://images.unsplash.com/photo-1603199506016-b9a594b593c0?w=160&auto=format&fit=crop&q=80", href: "/products?category=kitchen-dining" },
  { name: "Electrical & Lighting", detail: "Bright ideas for home and work", image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=160&auto=format&fit=crop&q=80", href: "/products?category=electrical-lighting" },
];

type PromotionalProduct = {
  id: string;
  name: string;
  slug: string;
  image: string;
  discountPercent: number;
};

const AnnouncementBar = () => {
  const [promotionalProducts, setPromotionalProducts] = useState<PromotionalProduct[]>([]);

  useEffect(() => {
    let active = true;

    async function loadPromotionalProducts() {
      try {
        const response = await apiRequest<StorefrontPromotionsResponse>(
          "/promotions/storefront",
        );

        const products = (response.promotions ?? [])
          .map(({ product }) => {
            const price = Number(product.price);
            const discountAmount = Number(product.discountAmount);
            const discountPercent = price > 0 && discountAmount > 0
              ? Math.round((discountAmount / price) * 100)
              : 0;

            return product.image?.url && discountPercent > 0
              ? {
                  id: product.id,
                  name: product.name,
                  slug: product.slug,
                  image: product.image.url,
                  discountPercent,
                }
              : null;
          })
          .filter((product): product is PromotionalProduct => product !== null);

        if (active) setPromotionalProducts(products);
      } catch {
        if (active) setPromotionalProducts([]);
      }
    }

    void loadPromotionalProducts();

    return () => {
      active = false;
    };
  }, []);

  const repeatCount = promotionalProducts.length > 0
    ? Math.max(1, Math.ceil(1400 / (promotionalProducts.length * 280)))
    : 1;
  const marqueeProducts = Array.from(
    { length: repeatCount },
    () => promotionalProducts,
  ).flat();

  return (
    <div className="bg-[var(--shop-navy)] text-white">
      <div className={`header-inner mx-auto grid items-center gap-x-2 py-2 sm:gap-4 sm:py-1 ${promotionalProducts.length > 0 ? "min-h-[48px] grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] gap-y-1 sm:min-h-[64px] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:grid-rows-1" : "min-h-[44px] grid-cols-2 sm:min-h-[48px] sm:grid-cols-2"}`}>
        <Link href="/returns-policy" className="col-start-1 row-start-1 flex min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap text-[10px] font-semibold transition-colors hover:text-[var(--shop-orange)] sm:col-auto sm:row-auto sm:gap-2 sm:text-xs">
          <RotateCcw size={15} className="text-[var(--shop-orange)]" aria-hidden="true" />
          <span><span className="hidden sm:inline">7-day easy returns</span><span className="sm:hidden">7-day returns</span></span>
        </Link>

        <div aria-label={promotionalProducts.length > 0 ? "Products currently on promotion" : "Explore ClickClickBuy categories"} className="shopsphere-ad-window group relative col-span-2 row-start-2 block min-w-0 w-full overflow-hidden rounded-md border border-white/10 bg-gradient-to-r from-[#101326] via-[#18264a] to-[#713b35] shadow-inner sm:col-span-1 sm:row-auto">
          <div className="shopsphere-ad-track flex w-max">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center" aria-hidden={copy === 1}>
                {promotionalProducts.length > 0 ? marqueeProducts.map((product, index) => (
                  <Link href={"/products/" + product.slug} key={product.id + "-" + index} tabIndex={copy === 1 ? -1 : 0} className="flex h-12 w-[220px] shrink-0 items-center gap-2.5 px-3 transition-colors hover:bg-white/10 sm:h-14 sm:w-[280px] sm:gap-3 sm:px-3.5">
                    <Image src={product.image} alt="" width={40} height={40} unoptimized className="h-9 w-9 shrink-0 rounded-md bg-white object-contain sm:h-10 sm:w-10" />
                    <span className="min-w-0"><span className="block truncate text-xs font-bold tracking-wide text-white sm:text-[13px]">{product.name}</span><span className="mt-0.5 block truncate text-[10px] font-semibold text-white/80">{product.discountPercent}% off</span></span>
                  </Link>
                )) : featuredCategories.map((category) => (
                  <Link href={category.href} key={category.name} tabIndex={copy === 1 ? -1 : 0} className="flex h-10 w-[190px] items-center gap-2 px-2 transition-colors hover:bg-white/10 sm:h-12 sm:w-[260px] sm:gap-2.5 sm:px-3">
                    <Image src={category.image} alt="" width={36} height={36} className="h-8 w-8 shrink-0 rounded object-cover sm:h-10 sm:w-10" />
                    <span className="min-w-0"><span className="block truncate text-[11px] font-extrabold tracking-wide text-white sm:text-xs">{category.name}</span><span className="hidden truncate text-[10px] font-medium text-white/80 sm:block">{category.detail}</span></span>
                    <span className="ml-auto shrink-0 rounded-full bg-[var(--shop-orange)] px-1.5 py-1 text-[8px] font-bold uppercase tracking-wider text-white sm:px-2 sm:text-[9px]">Explore</span>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>

        <Link href="/payment-information" className="col-start-2 row-start-1 flex shrink-0 items-center justify-self-end gap-1.5 whitespace-nowrap text-[10px] font-semibold transition-colors hover:text-[var(--shop-orange)] sm:col-auto sm:row-auto sm:gap-2 sm:text-xs">
          <ShieldCheck size={15} className="text-[var(--shop-orange)]" aria-hidden="true" />
          <span><span className="hidden sm:inline">Secure checkout</span><span className="sm:hidden">Secure</span></span>
        </Link>
      </div>
    </div>
  );
};

export default AnnouncementBar;
