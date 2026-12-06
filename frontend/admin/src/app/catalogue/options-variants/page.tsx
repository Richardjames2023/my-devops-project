"use client";

import { useMemo, useState } from "react";
import { Check, Layers3, Package, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import ProductConfigurationEditor, {
  type ProductConfigurationDraft,
} from "@/components/ProductConfigurationEditor";

type DemoVariant = { id: string; name: string; sku: string };
type DemoProduct = {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  isActive: boolean;
  variants: DemoVariant[];
};

const demoProducts: DemoProduct[] = [
  { id: "demo-tote", name: "Everyday Leather Tote", sku: "BAG-ELT-001", category: "Bags", price: 48500, isActive: true, variants: [
    { id: "tote-black", name: "Black / Standard", sku: "BAG-ELT-BLK" },
    { id: "tote-tan", name: "Tan / Standard", sku: "BAG-ELT-TAN" },
    { id: "tote-brown", name: "Brown / Standard", sku: "BAG-ELT-BRN" },
  ] },
  { id: "demo-sneakers", name: "Classic Court Sneakers", sku: "SHO-CCS-002", category: "Footwear", price: 62500, isActive: true, variants: [
    { id: "sneaker-38", name: "White / EU 38", sku: "SHO-CCS-WHT-38" },
    { id: "sneaker-39", name: "White / EU 39", sku: "SHO-CCS-WHT-39" },
    { id: "sneaker-40", name: "Black / EU 40", sku: "SHO-CCS-BLK-40" },
  ] },
  { id: "demo-watch", name: "Minimalist Wristwatch", sku: "ACC-MWW-003", category: "Accessories", price: 78500, isActive: true, variants: [
    { id: "watch-silver", name: "Silver", sku: "ACC-MWW-SLV" },
    { id: "watch-gold", name: "Gold", sku: "ACC-MWW-GLD" },
  ] },
  { id: "demo-shirt", name: "Essential Cotton Shirt", sku: "APP-ECS-004", category: "Clothing", price: 24500, isActive: true, variants: [
    { id: "shirt-s", name: "White / Small", sku: "APP-ECS-WHT-S" },
    { id: "shirt-m", name: "White / Medium", sku: "APP-ECS-WHT-M" },
    { id: "shirt-l", name: "Black / Large", sku: "APP-ECS-BLK-L" },
  ] },
  { id: "demo-crossbody", name: "Studio Crossbody Bag", sku: "BAG-SCB-005", category: "Bags", price: 39500, isActive: true, variants: [
    { id: "crossbody-black", name: "Black", sku: "BAG-SCB-BLK" },
    { id: "crossbody-cream", name: "Cream", sku: "BAG-SCB-CRM" },
  ] },
];

const emptyConfiguration = (): ProductConfigurationDraft => ({
  options: [],
  variants: [],
  customizations: [],
});

const demoConfigurations: Record<string, ProductConfigurationDraft> = {
  "demo-tote": {
    options: [
      { id: "tote-colour", name: "Colour", isRequired: true, values: [
        { id: "tote-black-value", value: "black", label: "Black" },
        { id: "tote-tan-value", value: "tan", label: "Tan" },
        { id: "tote-brown-value", value: "brown", label: "Brown" },
      ] },
    ],
    variants: [
      { variantId: "tote-black", selections: [{ optionName: "Colour", value: "black" }] },
      { variantId: "tote-tan", selections: [{ optionName: "Colour", value: "tan" }] },
      { variantId: "tote-brown", selections: [{ optionName: "Colour", value: "brown" }] },
    ],
    customizations: [
      { id: "tote-gift-note", name: "Gift note", type: "TEXT", isRequired: false, isActive: true, priceAdjustment: "0", minLength: "0", maxLength: "180", options: [] },
    ],
  },
  "demo-sneakers": {
    options: [
      { id: "sneaker-colour", name: "Colour", isRequired: true, values: [
        { id: "sneaker-white", value: "white", label: "White" },
        { id: "sneaker-black", value: "black", label: "Black" },
      ] },
      { id: "sneaker-size", name: "Size", isRequired: true, values: [
        { id: "sneaker-38-size", value: "38", label: "EU 38" },
        { id: "sneaker-39-size", value: "39", label: "EU 39" },
        { id: "sneaker-40-size", value: "40", label: "EU 40" },
      ] },
    ],
    variants: [
      { variantId: "sneaker-38", selections: [{ optionName: "Colour", value: "white" }, { optionName: "Size", value: "38" }] },
      { variantId: "sneaker-39", selections: [{ optionName: "Colour", value: "white" }, { optionName: "Size", value: "39" }] },
      { variantId: "sneaker-40", selections: [{ optionName: "Colour", value: "black" }, { optionName: "Size", value: "40" }] },
    ],
    customizations: [],
  },
};

const cloneConfiguration = (value: ProductConfigurationDraft): ProductConfigurationDraft =>
  JSON.parse(JSON.stringify(value)) as ProductConfigurationDraft;

function validateConfiguration(value: ProductConfigurationDraft, variants: DemoVariant[]): string | null {
  const names = value.options.map(option => option.name.trim().toLowerCase());
  if (names.some(name => !name)) return "Give every option group a name before saving.";
  if (new Set(names).size !== names.length) return "Option group names must be unique.";
  for (const option of value.options) {
    const values = option.values.map(item => item.value.trim().toLowerCase());
    if (!values.length || values.some(item => !item) || option.values.some(item => !item.label.trim())) return `Complete the values and labels in “${option.name}”.`;
    if (new Set(values).size !== values.length) return `Values in “${option.name}” must be unique.`;
  }
  if (value.options.length && variants.some(variant => {
    const assignment = value.variants.find(item => item.variantId === variant.id);
    return !assignment || value.options.some(option =>
      !assignment.selections.some(selection =>
        selection.optionName === option.name && option.values.some(item => item.value === selection.value),
      ),
    );
  })) return "Assign a valid value for every option group on each stocked variant.";
  const customizationNames = value.customizations.map(item => item.name.trim().toLowerCase());
  if (customizationNames.some(name => !name)) return "Give every customization a name before saving.";
  if (new Set(customizationNames).size !== customizationNames.length) return "Customization names must be unique.";
  for (const item of value.customizations) {
    if (!/^\\d+(?:\\.\\d{1,2})?$/.test(item.priceAdjustment)) return `Enter a valid price adjustment for “${item.name}”.`;
    if (item.type === "SELECT" && (!item.options.length || item.options.some(choice => !choice.label.trim() || !choice.value.trim() || !/^\\d+(?:\\.\\d{1,2})?$/.test(choice.priceAdjustment)))) return `Complete the choices and price adjustments for “${item.name}”.`;
    if (item.type === "TEXT") {
      const min = item.minLength === "" ? null : Number(item.minLength);
      const max = item.maxLength === "" ? null : Number(item.maxLength);
      if ((min !== null && (!Number.isInteger(min) || min < 0 || min > 500)) || (max !== null && (!Number.isInteger(max) || max < 0 || max > 500)) || (min !== null && max !== null && min > max)) return `Check the text length limits for “${item.name}”.`;
    }
  }
  return null;
}

export default function OptionsAndVariantsPage() {
  const [products] = useState(demoProducts);
  const [productId, setProductId] = useState(demoProducts[0].id);
  const [search, setSearch] = useState("");
  const [configurations, setConfigurations] = useState<Record<string, ProductConfigurationDraft>>(() =>
    Object.fromEntries(demoProducts.map(product => [product.id, cloneConfiguration(demoConfigurations[product.id] ?? emptyConfiguration())])),
  );
  const [configuration, setConfiguration] = useState<ProductConfigurationDraft>(() =>
    cloneConfiguration(demoConfigurations[demoProducts[0].id]),
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedProduct = products.find(product => product.id === productId) ?? null;
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter(product => !term || [product.name, product.sku, product.category].some(value => value.toLowerCase().includes(term)) || product.variants.some(variant => variant.sku.toLowerCase().includes(term)));
  }, [products, search]);

  function selectProduct(id: string) {
    setProductId(id);
    setConfiguration(cloneConfiguration(configurations[id] ?? emptyConfiguration()));
    setError("");
    setNotice("");
  }

  function savePreview() {
    if (!selectedProduct) return;
    const validationError = validateConfiguration(configuration, selectedProduct.variants);
    if (validationError) {
      setError(validationError);
      setNotice("");
      return;
    }
    setConfigurations(current => ({ ...current, [selectedProduct.id]: cloneConfiguration(configuration) }));
    setNotice("Preview saved in this page session. No backend or database was changed.");
    setError("");
  }

  function resetPreview() {
    const initial = cloneConfiguration(demoConfigurations[productId] ?? emptyConfiguration());
    setConfiguration(initial);
    setConfigurations(current => ({ ...current, [productId]: initial }));
    setError("");
    setNotice("This product's sample configuration has been reset.");
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 pb-12 pt-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Package size={14}/> Catalogue <span className="opacity-50">/</span><span className="text-foreground">Options & variants</span></div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-[family-name:var(--font-aftika-soft)] text-3xl font-bold tracking-tight">Options & variants</h1>
            <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-600">Preview mode</span>
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">Explore product option groups, stocked variant assignments and customer add-ons. This page currently uses sample data only.</p>
        </div>
        <button type="button" onClick={resetPreview} disabled={!selectedProduct} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-muted px-4 text-xs font-semibold hover:bg-muted/70 disabled:opacity-50"><RefreshCw size={14}/> Reset sample</button>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3 rounded-2xl bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Sample products</h2><span className="rounded-full bg-muted px-2 py-1 text-[10px] text-muted-foreground">{products.length}</span></div>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search products or SKU" className="h-10 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/>
          </div>
          <div className="max-h-[680px] space-y-1 overflow-y-auto pr-1">
            {filteredProducts.map(product => <button key={product.id} type="button" onClick={() => selectProduct(product.id)} className={`w-full rounded-xl p-3 text-left transition-colors ${product.id === productId ? "bg-[#0D62F1]/10 ring-1 ring-[#0D62F1]/20" : "hover:bg-muted/60"}`}>
              <span className="flex items-start justify-between gap-2"><span className="min-w-0 text-xs font-semibold leading-5">{product.name}</span>{product.id === productId && <Check size={15} className="mt-0.5 shrink-0 text-[#0D62F1]"/>}</span>
              <span className="mt-1 block truncate text-[10px] text-muted-foreground">{product.category} · {product.variants.length} variants</span>
              <span className="mt-1 block text-[10px] text-muted-foreground">{product.sku}</span>
            </button>)}
            {filteredProducts.length === 0 && <p className="py-8 text-center text-xs text-muted-foreground">No matching sample products.</p>}
          </div>
          <p className="border-t border-border/60 pt-3 text-[10px] leading-4 text-muted-foreground">Sample catalogue for frontend review. These are not live store products.</p>
        </aside>

        <section className="min-w-0 space-y-4">
          {!selectedProduct ? <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl bg-card p-8 text-center shadow-sm"><Layers3 size={28} className="mb-3 text-muted-foreground"/><h2 className="text-sm font-semibold">Select a product</h2><p className="mt-1 text-xs text-muted-foreground">Choose a sample product to configure its options and variants.</p></div> :
            <>
              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold">{selectedProduct.name}</h2><span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-600">Sample product</span></div><p className="mt-1 text-xs text-muted-foreground">{selectedProduct.category} · {selectedProduct.variants.length} stocked variants · {selectedProduct.sku}</p></div>
                <div className="shrink-0 text-sm font-semibold tabular-nums">₦{selectedProduct.price.toLocaleString("en-NG")}</div>
              </div>
              {error && <div role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-4 py-3 text-xs text-rose-600">{error}</div>}
              {notice && <div role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-600">{notice}</div>}
              <div className="space-y-4 rounded-2xl bg-card p-3 shadow-sm sm:p-5">
                <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="text-sm font-semibold">Product configuration</h3><p className="mt-1 text-xs text-muted-foreground">Changes are local to this preview and are not sent to the backend.</p></div><SlidersHorizontal size={18} className="text-muted-foreground"/></div>
                <ProductConfigurationEditor
                  value={configuration}
                  variants={selectedProduct.variants}
                  onChange={next => { setConfiguration(next); setError(""); setNotice(""); }}
                />
                <div className="flex flex-col-reverse justify-between gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-center">
                  <p className="max-w-xl text-[10px] leading-4 text-muted-foreground">This preview lets you test option groups, value labels, variant assignments and product customizations. Changes are kept only in the current page session.</p>
                  <button type="button" onClick={savePreview} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0D62F1] px-5 text-sm font-semibold text-white hover:bg-blue-700"><Check size={15}/> Save preview</button>
                </div>
              </div>
            </>}
        </section>
      </div>
    </div>
  );
}
