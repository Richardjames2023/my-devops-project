import type { ProductType } from "@/types";

export type CatalogApiProduct = {
  id: string;
  name: string;
  slug: string;
  shortDescription?: string | null;
  description: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  basePrice: string;
  compareAtPrice?: string | null;
  specifications?: Array<{ name: string; value: string }>;
  priceFrom: string;
  priceTo: string;
  inStock: boolean;
  category: { id: string; name: string; slug: string };
  images: Array<{ id: string; url: string; altText: string | null; isPrimary: boolean }>;
  variants: Array<{ id: string; name: string; price: string; compareAtPrice?: string | null; availableQuantity: number; inStock: boolean }>;
  reviewSummary?: { averageRating: number | null; totalReviews: number };
};

export function mapCatalogProduct(source: CatalogApiProduct): ProductType {
  const variants = source.variants ?? [];
  const firstVariant = variants[0];
  const images = source.images ?? [];
  const orderedImages = [...images]
    .filter((image) => Boolean(image.url))
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const uniqueImageUrls = [...new Set(orderedImages.map((image) => image.url))];
  const productImages = uniqueImageUrls.reduce<Record<string, string>>((result, url, index) => {
    result[index === 0 ? "default" : `gallery-${index}`] = url;
    return result;
  }, {});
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
    shortDescription: source.shortDescription ?? "",
    description: source.description ?? "",
    seoTitle: source.seoTitle ?? "",
    seoDescription: source.seoDescription ?? "",
    price,
    specifications: source.specifications ?? [],
    compareAtPrice: firstVariant?.compareAtPrice != null
      ? Number(firstVariant.compareAtPrice)
      : source.compareAtPrice != null ? Number(source.compareAtPrice) : null,
    reviewSummary: source.reviewSummary ?? null,
    availableQuantity,
    sizes: [],
    colors: [],
    tags: [],
    stockStatus: !source.inStock ? "out-of-stock" : availableQuantity !== null && availableQuantity <= 5 ? "low-stock" : "in-stock",
    images: productImages,
  };
}
