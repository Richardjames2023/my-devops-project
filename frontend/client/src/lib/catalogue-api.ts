import type { ProductType } from "@/types";

export type CatalogApiProduct = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  basePrice: string;
  priceFrom: string;
  priceTo: string;
  inStock: boolean;
  category: { id: string; name: string; slug: string };
  images: Array<{ id: string; url: string; altText: string | null; isPrimary: boolean }>;
  variants: Array<{ id: string; name: string; price: string; availableQuantity: number; inStock: boolean }>;
  reviewSummary?: { averageRating: number | null; totalReviews: number };
};

export function mapCatalogProduct(source: CatalogApiProduct): ProductType {
  const variants = source.variants ?? [];
  const firstVariant = variants[0];
  const images = source.images ?? [];
  const primary = images.find((image) => image.isPrimary) ?? images[0];
  const price = Number(firstVariant?.price ?? source.priceFrom ?? source.basePrice);
  const availableQuantity = firstVariant?.availableQuantity ?? (source.inStock ? null : 0);
  return {
    id: source.id,
    slug: source.slug,
    productVariantId: firstVariant?.id,
    variants,
    sku: "",
    name: source.name,
    brand: "",
    categoryName: source.category.name,
    categorySlug: source.category.slug,
    shortDescription: source.description ?? "",
    description: source.description ?? "",
    price,
    reviewSummary: source.reviewSummary ?? null,
    availableQuantity,
    sizes: [],
    colors: [],
    tags: [],
    stockStatus: !source.inStock ? "out-of-stock" : availableQuantity !== null && availableQuantity <= 5 ? "low-stock" : "in-stock",
    images: primary ? { default: primary.url } : {},
  };
}
