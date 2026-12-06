"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Image as ImageIcon,
  Loader2, MoreHorizontal, Package, Plus, RefreshCw, Search, SlidersHorizontal,
  X,
} from "lucide-react";

type ProductImage = { id: string; url: string; altText?: string | null; isPrimary?: boolean };
type ProductVariant = {
  id: string;
  sku: string;
  name: string;
  price: string;
  isActive: boolean;
  inventory?: { quantity: number; reservedQuantity: number; quarantineQuantity: number } | null;
};
type Product = {
  id: string;
  name: string;
  slug: string;
  basePrice: string;
  isActive: boolean;
  category: { id: string; name: string } | null;
  images: ProductImage[];
  variants: ProductVariant[];
};
type ProductResponse = {
  items: Product[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\/$/, "");
const PAGE_SIZE = 20;

function formatMoney(value: string | number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency", currency: "NGN", maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function availableStock(product: Product) {
  return product.variants.reduce((total, variant) => {
    const inventory = variant.inventory;
    return total + (inventory
      ? Math.max(inventory.quantity - inventory.reservedQuantity - inventory.quarantineQuantity, 0)
      : 0);
  }, 0);
}

function stockLabel(product: Product) {
  if (!product.variants.length) return { label: "No variants", tone: "muted" };
  const quantity = availableStock(product);
  if (quantity <= 0) return { label: "Out of stock", tone: "danger" };
  if (quantity <= 10) return { label: `${quantity} left`, tone: "warning" };
  return { label: `${quantity} in stock`, tone: "success" };
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<"newest" | "name" | "price-low" | "price-high">("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  const loadProducts = useCallback(async (requestedPage = page) => {
    setLoading(true);
    setError(null);
    setAuthRequired(false);
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/products/admin?page=${requestedPage}&limit=${PAGE_SIZE}`, {
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 401 || response.status === 403) {
        setAuthRequired(true);
        throw new Error("Your staff session is not connected to this catalogue yet.");
      }
      if (!response.ok) throw new Error(payload.message || `Unable to load products (${response.status}).`);
      const data = payload as ProductResponse;
      setProducts(Array.isArray(data.items) ? data.items : []);
      setTotal(data.pagination?.total ?? 0);
      setTotalPages(Math.max(data.pagination?.totalPages ?? 1, 1));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load products.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { void loadProducts(page); }, [loadProducts, page]);

  const categories = useMemo(() => {
    const names = Array.from(new Set(products.map((product) => product.category?.name).filter(Boolean))) as string[];
    return names.sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = products.filter((product) => {
      const matchesSearch = !query || [product.name, product.slug, product.category?.name ?? "", ...product.variants.map((variant) => variant.sku)]
        .some((value) => value.toLowerCase().includes(query));
      const matchesStatus = status === "all" || (status === "active" ? product.isActive : !product.isActive);
      const matchesCategory = category === "all" || product.category?.name === category;
      return matchesSearch && matchesStatus && matchesCategory;
    });
    return [...filtered].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "price-low") return Number(a.basePrice) - Number(b.basePrice);
      if (sort === "price-high") return Number(b.basePrice) - Number(a.basePrice);
      return 0;
    });
  }, [products, search, status, category, sort]);

  const activeOnPage = products.filter((product) => product.isActive).length;
  const lowStockOnPage = products.filter((product) => {
    const stock = availableStock(product);
    return product.variants.length > 0 && stock > 0 && stock <= 10;
  }).length;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-7 pb-10 pt-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Package size={14} /> Catalogue <span>/</span><span className="text-foreground">Products</span>
          </div>
          <h1 className="font-[family-name:var(--font-aftika-soft)] text-2xl font-bold tracking-tight sm:text-3xl">Products</h1>
          <p className="text-sm text-muted-foreground">Manage your catalogue, product details, pricing and availability.</p>
        </div>
        <button type="button" disabled title="Product creation will be enabled with the shared admin session and catalogue form." className="inline-flex h-10 cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-[#0D62F1] px-4 text-sm font-semibold text-white opacity-55">
          <Plus size={16} /> Add product
        </button>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Products in catalogue</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{loading ? "—" : total.toLocaleString("en-NG")}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Across all catalogue pages</p>
        </div>
        <div className="rounded-2xl bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Active on this page</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{loading ? "—" : activeOnPage}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Of the currently loaded products</p>
        </div>
        <div className="rounded-2xl bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">Low stock on this page</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{loading ? "—" : lowStockOnPage}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">10 or fewer available units</p>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by product, SKU or category..." className="h-11 w-full rounded-xl bg-muted/55 pl-10 pr-10 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:bg-muted focus:ring-2 focus:ring-[#0D62F1]/20" />
            {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X size={15}/></button>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-10 items-center gap-2 rounded-xl bg-muted/55 px-3 text-xs text-muted-foreground">
              <SlidersHorizontal size={14}/>
              <select value={category} onChange={(event) => setCategory(event.target.value)} className="max-w-36 bg-transparent text-foreground outline-none">
                <option value="all">All categories</option>
                {categories.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label className="flex h-10 items-center gap-2 rounded-xl bg-muted/55 px-3 text-xs text-muted-foreground">
              Sort
              <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} className="bg-transparent text-foreground outline-none">
                <option value="newest">Newest</option><option value="name">Name</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option>
              </select>
            </label>
            <button type="button" onClick={() => void loadProducts(page)} disabled={loading} aria-label="Refresh products" className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-muted/55 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50">
              {loading ? <Loader2 size={16} className="animate-spin"/> : <RefreshCw size={16}/>}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["all", "active", "inactive"] as const).map((value) => (
            <button key={value} type="button" onClick={() => setStatus(value)} className={`rounded-full px-3.5 py-2 text-xs font-medium capitalize transition-colors ${status === value ? "bg-foreground text-background" : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
              {value === "all" ? "All products" : value}
            </button>
          ))}
          {(search || status !== "all" || category !== "all") && <button type="button" onClick={() => {setSearch("");setStatus("all");setCategory("all");}} className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">Clear filters <X size={13}/></button>}
        </div>

        {loading ? (
          <div role="status" aria-label="Loading products" aria-busy="true" className="space-y-3 py-2">
            {Array.from({length:7},(_,index)=><div key={index} className="flex animate-pulse items-center gap-4 rounded-xl bg-muted/25 p-3"><div className="h-12 w-12 rounded-lg bg-muted"/><div className="flex-1 space-y-2"><div className="h-3 w-1/3 rounded bg-muted"/><div className="h-3 w-1/5 rounded bg-muted"/></div><div className="hidden h-4 w-24 rounded bg-muted sm:block"/><div className="h-4 w-20 rounded bg-muted"/></div>)}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted/25 px-5 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-600"><AlertCircle size={21}/></div>
            <h2 className="text-base font-semibold">{authRequired ? "Admin authentication required" : "Products couldn't be loaded"}</h2>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">{error} {authRequired ? "The catalogue API is protected by staff authentication. We need to connect the shared admin session before live product data can appear here." : "Check the API connection and try again."}</p>
            <button type="button" onClick={() => void loadProducts(page)} className="mt-1 inline-flex h-9 items-center gap-2 rounded-lg bg-foreground px-3 text-xs font-semibold text-background"><RefreshCw size={14}/> Try again</button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-muted/25 px-5 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><Package size={22}/></div>
            <h2 className="text-base font-semibold">{products.length ? "No matching products" : "Your catalogue is empty"}</h2>
            <p className="max-w-sm text-sm text-muted-foreground">{products.length ? "Try changing your search or filters." : "Products will appear here once the catalogue is connected."}</p>
            {products.length > 0 && <button type="button" onClick={() => {setSearch("");setStatus("all");setCategory("all");}} className="mt-2 text-xs font-semibold text-[#0D62F1]">Clear filters</button>}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left">
                <thead><tr className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><th className="px-3 py-3">Product</th><th className="px-3 py-3">Category</th><th className="px-3 py-3">Price</th><th className="px-3 py-3">Inventory</th><th className="px-3 py-3">Status</th><th className="px-3 py-3"/></tr></thead>
                <tbody>
                  {filteredProducts.map((product) => {
                    const stock = stockLabel(product);
                    const image = product.images.find((item) => item.isPrimary) ?? product.images[0];
                    return <tr key={product.id} className="group transition-colors hover:bg-muted/25">
                      <td className="px-3 py-3"><div className="flex items-center gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/60">{image ? <img src={image.url} alt={image.altText || product.name} className="h-full w-full object-cover"/> : <ImageIcon size={18} className="text-muted-foreground"/>}</div><div className="min-w-0"><p className="max-w-[260px] truncate text-sm font-semibold">{product.name}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{product.variants.length} variants · {product.slug}</p></div></div></td>
                      <td className="px-3 py-3 text-sm text-muted-foreground">{product.category?.name ?? "Uncategorised"}</td>
                      <td className="px-3 py-3 text-sm font-semibold tabular-nums">{formatMoney(product.basePrice)}</td>
                      <td className="px-3 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-medium ${stock.tone === "danger" ? "bg-red-500/10 text-red-600" : stock.tone === "warning" ? "bg-amber-500/10 text-amber-600" : stock.tone === "success" ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{stock.label}</span></td>
                      <td className="px-3 py-3"><span className={`inline-flex items-center gap-1.5 text-xs ${product.isActive ? "text-emerald-600" : "text-muted-foreground"}`}><span className={`h-1.5 w-1.5 rounded-full ${product.isActive ? "bg-emerald-500" : "bg-muted-foreground"}`}/>{product.isActive ? "Active" : "Inactive"}</span></td>
                      <td className="px-3 py-3 text-right"><button type="button" aria-label={`More actions for ${product.name}`} title="Product actions will be enabled with product detail and edit workflows" className="rounded-lg p-2 text-muted-foreground opacity-60"><MoreHorizontal size={17}/></button></td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 md:hidden">
              {filteredProducts.map((product) => {
                const image = product.images.find((item) => item.isPrimary) ?? product.images[0];
                const stock = stockLabel(product);
                return <div key={product.id} className="flex gap-3 rounded-xl bg-muted/25 p-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">{image ? <img src={image.url} alt={image.altText || product.name} className="h-full w-full object-cover"/> : <ImageIcon size={18} className="text-muted-foreground"/>}</div>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{product.name}</p><p className="mt-0.5 text-xs text-muted-foreground">{product.category?.name ?? "Uncategorised"}</p><div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-xs font-semibold">{formatMoney(product.basePrice)}</span><span className="text-[11px] text-muted-foreground">·</span><span className="text-[11px] text-muted-foreground">{stock.label}</span></div></div>
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${product.isActive ? "bg-emerald-500" : "bg-muted-foreground"}`}/>
                </div>;
              })}
            </div>
          </>
        )}

        {!loading && !error && total > 0 && (
          <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">Showing {Math.min((page-1)*PAGE_SIZE+1,total)}–{Math.min(page*PAGE_SIZE,total)} of {total} products</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => {const next= Math.max(1,page-1);setPage(next);}} disabled={page<=1} className="inline-flex h-9 items-center gap-1 rounded-lg bg-muted/60 px-3 text-xs font-medium disabled:opacity-40"><ChevronLeft size={14}/> Previous</button>
              <span className="px-2 text-xs tabular-nums text-muted-foreground">Page {page} of {totalPages}</span>
              <button type="button" onClick={() => {const next=Math.min(totalPages,page+1);setPage(next);}} disabled={page>=totalPages} className="inline-flex h-9 items-center gap-1 rounded-lg bg-muted/60 px-3 text-xs font-medium disabled:opacity-40">Next <ChevronRight size={14}/></button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
