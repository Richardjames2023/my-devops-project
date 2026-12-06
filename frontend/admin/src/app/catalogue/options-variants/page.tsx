"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Layers3, Loader2, Package, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import ProductConfigurationEditor, {
  type ProductConfigurationDraft,
  type ProductOptionDraft,
  type ProductCustomizationDraft,
} from "@/components/ProductConfigurationEditor";
import { apiRequest } from "@/lib/promotions-api";

type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  basePrice: string | number;
  isActive: boolean;
  category: { id: string; name: string } | null;
  variants: { id: string; name: string; sku: string; isDefault: boolean; isActive: boolean }[];
};

type ConfigurationResponse = {
  id: string;
  options: {
    id: string; name: string; isRequired: boolean; sortOrder: number;
    values: { id: string; value: string; label: string; sortOrder: number }[];
  }[];
  variants: {
    id: string; name: string; sku: string; isDefault?: boolean;
    optionValues: {
      option: { id: string; name: string };
      optionValue: { id: string; value: string; label: string };
    }[];
  }[];
  customizations: {
    id: string; name: string; type: "TEXT" | "SELECT" | "BOOLEAN";
    isRequired: boolean; priceAdjustment: string | number;
    minLength: number | null; maxLength: number | null;
    sortOrder: number; isActive: boolean;
    options: { id: string; label: string; value: string; priceAdjustment: string | number; sortOrder: number }[];
  }[];
};

const emptyConfiguration = (): ProductConfigurationDraft => ({
  options: [], variants: [], customizations: [],
});

function toDraft(configuration: ConfigurationResponse): ProductConfigurationDraft {
  const options: ProductOptionDraft[] = configuration.options.map(option => ({
    id: option.id,
    name: option.name,
    isRequired: option.isRequired,
    values: option.values.map(value => ({
      id: value.id, value: value.value, label: value.label,
    })),
  }));
  const customizations: ProductCustomizationDraft[] = configuration.customizations.map(item => ({
    id: item.id,
    name: item.name,
    type: item.type,
    isRequired: item.isRequired,
    isActive: item.isActive,
    priceAdjustment: String(item.priceAdjustment),
    minLength: item.minLength == null ? "" : String(item.minLength),
    maxLength: item.maxLength == null ? "" : String(item.maxLength),
    options: item.options.map(option => ({
      id: option.id,
      label: option.label,
      value: option.value,
      priceAdjustment: String(option.priceAdjustment),
    })),
  }));
  const variants = configuration.variants.filter(variant => variant.optionValues.length > 0).map(variant => ({
    variantId: variant.id,
    selections: variant.optionValues.map(selection => ({
      optionName: selection.option.name,
      value: selection.optionValue.value,
    })),
  }));
  return { options, variants, customizations };
}

function validateDraft(configuration: ProductConfigurationDraft, variants: AdminProduct["variants"]): string | null {
  const optionNames = configuration.options.map(option => option.name.trim().toLowerCase());
  if (optionNames.some(name => !name)) return "Every option group needs a name.";
  if (new Set(optionNames).size !== optionNames.length) return "Option group names must be unique.";
  for (const option of configuration.options) {
    const values = option.values.map(item => item.value.trim().toLowerCase());
    if (values.some(value => !value) || option.values.some(item => !item.label.trim())) return `Complete every value and label in “${option.name}”.`;
    if (new Set(values).size !== values.length) return `Values in “${option.name}” must be unique.`;
  }
  if (configuration.options.length > 0) {
    if (!variants.length) return "This product has no variants. Add variants before configuring option groups.";
    if (configuration.variants.length !== variants.length) return "Every product variant needs an option assignment.";
    for (const variant of variants) {
      const assignment = configuration.variants.find(item => item.variantId === variant.id);
      if (!assignment || configuration.options.some(option =>
        !assignment.selections.some(selection =>
          selection.optionName === option.name && option.values.some(value => value.value === selection.value),
        ),
      )) return `Complete the option selections for ${variant.name || variant.sku}.`;
    }
  }
  const names = configuration.customizations.map(item => item.name.trim().toLowerCase());
  if (names.some(name => !name)) return "Every customization needs a name.";
  if (new Set(names).size !== names.length) return "Customization names must be unique.";
  for (const item of configuration.customizations) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(item.priceAdjustment)) return `Enter a valid base price adjustment for “${item.name}”.`;
    if (item.type === "SELECT") {
      if (!item.options.length || item.options.some(choice => !choice.label.trim() || !choice.value.trim())) return `Add complete choices for “${item.name}”.`;
      const labels = item.options.map(choice => choice.label.trim().toLowerCase());
      if (new Set(labels).size !== labels.length) return `Choices for “${item.name}” must be unique.`;
      if (item.options.some(choice => !/^\d+(?:\.\d{1,2})?$/.test(choice.priceAdjustment))) return `Check the choice price adjustments for “${item.name}”.`;
    }
    if (item.type === "TEXT") {
      const min = item.minLength === "" ? null : Number(item.minLength);
      const max = item.maxLength === "" ? null : Number(item.maxLength);
      if ((min !== null && (!Number.isInteger(min) || min < 0 || min > 500)) ||
          (max !== null && (!Number.isInteger(max) || max < 0 || max > 500)) ||
          (min !== null && max !== null && min > max)) return `Check the text length limits for “${item.name}”.`;
    }
  }
  return null;
}

function toPayload(configuration: ProductConfigurationDraft) {
  return {
    options: configuration.options.map((option, sortOrder) => ({
      name: option.name.trim(),
      isRequired: option.isRequired,
      sortOrder,
      values: option.values.map((value, valueOrder) => ({
        value: value.value.trim(),
        label: value.label.trim(),
        sortOrder: valueOrder,
      })),
    })),
    variants: configuration.variants.filter(assignment => assignment.selections.length > 0).map(assignment => ({
      variantId: assignment.variantId,
      selections: assignment.selections.map(selection => ({
        optionName: selection.optionName.trim(),
        value: selection.value.trim(),
      })),
    })),
    customizations: configuration.customizations.map((item, sortOrder) => ({
      name: item.name.trim(),
      type: item.type,
      isRequired: item.isRequired,
      isActive: item.isActive,
      priceAdjustment: item.priceAdjustment,
      minLength: item.type === "TEXT" && item.minLength !== "" ? Number(item.minLength) : null,
      maxLength: item.type === "TEXT" && item.maxLength !== "" ? Number(item.maxLength) : null,
      sortOrder,
      options: item.type === "SELECT" ? item.options.map((choice, choiceOrder) => ({
        label: choice.label.trim(),
        value: choice.value.trim(),
        priceAdjustment: choice.priceAdjustment,
        sortOrder: choiceOrder,
      })) : [],
    })),
  };
}

export default function OptionsAndVariantsPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [productId, setProductId] = useState("");
  const [search, setSearch] = useState("");
  const [configuration, setConfiguration] = useState<ProductConfigurationDraft>(emptyConfiguration);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingConfiguration, setLoadingConfiguration] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    setError("");
    try {
      const result = await apiRequest<{ items: AdminProduct[] }>("/api/v1/products/admin?page=1&limit=100");
      setProducts(result.items);
      setProductId(current => current && result.items.some(item => item.id === current)
        ? current : result.items[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load products.");
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => { void loadProducts(); }, [loadProducts]);

  const selectedProduct = products.find(product => product.id === productId) ?? null;
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter(product => !term ||
      product.name.toLowerCase().includes(term) ||
      product.slug.toLowerCase().includes(term) ||
      product.category?.name.toLowerCase().includes(term) ||
      product.variants.some(variant => variant.sku.toLowerCase().includes(term)),
    );
  }, [products, search]);

  const loadConfiguration = useCallback(async (id: string) => {
    if (!id) { setConfiguration(emptyConfiguration()); return; }
    setLoadingConfiguration(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ configuration: ConfigurationResponse }>(`/api/v1/products/${id}/configuration`);
      setConfiguration(toDraft(result.configuration));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this product configuration.");
      setConfiguration(emptyConfiguration());
    } finally {
      setLoadingConfiguration(false);
    }
  }, []);

  useEffect(() => { void loadConfiguration(productId); }, [productId, loadConfiguration]);

  async function saveConfiguration() {
    if (!selectedProduct) return;
    const validationError = validateDraft(configuration, selectedProduct.variants);
    if (validationError) { setError(validationError); setNotice(""); return; }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ configuration: ConfigurationResponse }>(
        `/api/v1/products/${selectedProduct.id}/configuration`,
        { method: "PUT", body: JSON.stringify(toPayload(configuration)) },
      );
      setConfiguration(toDraft(result.configuration));
      setNotice("Product options, variant assignments and customizations saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this configuration.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 pb-12 pt-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Package size={14}/> Catalogue <span className="opacity-50">/</span><span className="text-foreground">Options & variants</span></div>
          <h1 className="font-[family-name:var(--font-aftika-soft)] text-3xl font-bold tracking-tight">Options & variants</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">Manage the option groups customers choose from, assign those choices to stocked variants, and configure product-specific add-ons.</p>
        </div>
        <button type="button" onClick={() => { void loadProducts(); if (productId) void loadConfiguration(productId); }} disabled={loadingProducts || loadingConfiguration} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-muted px-4 text-xs font-semibold hover:bg-muted/70 disabled:opacity-50"><RefreshCw size={14}/> Refresh</button>
      </div>

      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3 rounded-2xl bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Products</h2><span className="rounded-full bg-muted px-2 py-1 text-[10px] text-muted-foreground">{products.length}</span></div>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search products or SKU" className="h-10 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/>
          </div>
          {loadingProducts ? <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground"><Loader2 size={15} className="animate-spin"/> Loading products…</div> :
            filteredProducts.length === 0 ? <p className="py-8 text-center text-xs text-muted-foreground">No matching products.</p> :
            <div className="max-h-[680px] space-y-1 overflow-y-auto pr-1">
              {filteredProducts.map(product => <button key={product.id} type="button" onClick={() => setProductId(product.id)} className={`w-full rounded-xl p-3 text-left transition-colors ${product.id === productId ? "bg-[#0D62F1]/10 ring-1 ring-[#0D62F1]/20" : "hover:bg-muted/60"}`}>
                <span className="flex items-start justify-between gap-2"><span className="min-w-0 text-xs font-semibold leading-5">{product.name}</span>{product.id === productId && <Check size={15} className="mt-0.5 shrink-0 text-[#0D62F1]"/>}</span>
                <span className="mt-1 block truncate text-[10px] text-muted-foreground">{product.category?.name ?? "Uncategorised"} · {product.variants.length} variants</span>
              </button>)}
            </div>}
          <p className="border-t border-border/60 pt-3 text-[10px] leading-4 text-muted-foreground">Showing up to 100 products from the admin catalogue.</p>
        </aside>

        <section className="min-w-0 space-y-4">
          {!selectedProduct ? <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl bg-card p-8 text-center shadow-sm"><Layers3 size={28} className="mb-3 text-muted-foreground"/><h2 className="text-sm font-semibold">Select a product</h2><p className="mt-1 text-xs text-muted-foreground">Choose a product from the list to manage its options and variants.</p></div> :
            <>
              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold">{selectedProduct.name}</h2><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${selectedProduct.isActive ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{selectedProduct.isActive ? "Active" : "Inactive"}</span></div><p className="mt-1 text-xs text-muted-foreground">{selectedProduct.category?.name ?? "Uncategorised"} · {selectedProduct.variants.length} variants · {selectedProduct.slug}</p></div>
                <button type="button" onClick={() => void loadConfiguration(selectedProduct.id)} disabled={loadingConfiguration || saving} className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-muted px-3 text-xs font-semibold hover:bg-muted/70 disabled:opacity-50"><RefreshCw size={13}/> Reload configuration</button>
              </div>
              {error && <div role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-4 py-3 text-xs text-rose-600">{error}</div>}
              {notice && <div role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-600">{notice}</div>}
              {loadingConfiguration ? <div className="flex min-h-64 items-center justify-center gap-2 rounded-2xl bg-card text-sm text-muted-foreground"><Loader2 size={17} className="animate-spin"/> Loading product configuration…</div> :
                <div className="space-y-4 rounded-2xl bg-card p-3 shadow-sm sm:p-5">
                  <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Product configuration</h3><p className="mt-1 text-xs text-muted-foreground">Changes are saved to the product configuration in the backend.</p></div><SlidersHorizontal size={18} className="text-muted-foreground"/></div>
                  <ProductConfigurationEditor
                    value={configuration}
                    variants={selectedProduct.variants.map(variant => ({ id: variant.id, name: variant.name, sku: variant.sku }))}
                    onChange={setConfiguration}
                  />
                  <div className="flex flex-col-reverse justify-between gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-center">
                    <p className="text-[10px] leading-4 text-muted-foreground">Option groups and customizations are stored per product. Variant inventory and pricing remain managed in the product and inventory workflows.</p>
                    <button type="button" onClick={() => void saveConfiguration()} disabled={saving || loadingConfiguration} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0D62F1] px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? <><Loader2 size={15} className="animate-spin"/> Saving…</> : <><Check size={15}/> Save configuration</>}</button>
                  </div>
                </div>}
            </>}
        </section>
      </div>
    </div>
  );
}
