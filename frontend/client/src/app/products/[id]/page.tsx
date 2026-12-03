"use client";

import ProductDetailsClient from "@/components/ProductDetailsClient";
import { apiRequest } from "@/lib/api/client";
import { mapCatalogProduct, type CatalogApiProduct } from "@/lib/catalogue-api";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

export default function ProductPage() {
  const params = useParams<{ id: string }>();
  const [product, setProduct] = useState<ReturnType<typeof mapCatalogProduct> | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ product: CatalogApiProduct }>(`/products/${encodeURIComponent(params.id)}`)
      .then((result) => { if (active) setProduct(mapCatalogProduct(result.product)); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [params.id]);

  if (loading) return <main className="mx-auto max-w-7xl px-4 py-20 text-center">Loading product…</main>;
  if (failed || !product) return <main className="mx-auto max-w-7xl px-4 py-20 text-center"><h1 className="text-xl font-semibold">Product not found</h1><p className="mt-2">This product may no longer be available.</p><Link className="mt-5 inline-block font-semibold text-[var(--shop-orange)]" href="/products">Back to products</Link></main>;

  const selectedSize = "";
  const selectedColor = "default";
  return <ProductDetailsClient product={product} selectedSize={selectedSize} selectedColor={selectedColor} />;
}
