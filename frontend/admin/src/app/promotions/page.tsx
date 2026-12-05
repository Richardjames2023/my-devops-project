"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Archive, BadgePercent, CheckCircle2, CircleDollarSign, Loader2,
  Plus, RefreshCw, Search,
  ShoppingBag, Tag, TicketPercent, Truck, X,
} from "lucide-react";
import {
  apiRequest, clearStaffSession, dateTimeLocal, money, staffLogin,
  type CatalogCategory, type CatalogProduct, type Promotion, type PromotionDiscountType,
  type PromotionInput, type PromotionMethod, type PromotionPreview, type PromotionStatus,
} from "@/lib/promotions-api";

type Staff = { id: string; email: string; firstName: string; lastName: string; roles: string[]; permissions: string[] };
type PromotionForm = {
  name: string; description: string; applicationMethod: PromotionMethod; code: string;
  discountType: PromotionDiscountType; discountValue: string; maxDiscountAmount: string;
  minimumSubtotal: string; minimumQuantity: string; usageLimit: string; perCustomerLimit: string;
  priority: string; isStackable: boolean; startsAt: string; endsAt: string; status: PromotionStatus;
  productIds: string[]; categoryIds: string[];
};

const STATUSES: PromotionStatus[] = ["DRAFT", "SCHEDULED", "ACTIVE", "PAUSED", "ENDED"];
const statusStyles: Record<PromotionStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  SCHEDULED: "bg-sky-500/10 text-sky-500",
  ACTIVE: "bg-emerald-500/10 text-emerald-500",
  PAUSED: "bg-amber-500/10 text-amber-500",
  ENDED: "bg-muted text-muted-foreground",
};

function localDate(daysFromNow = 0) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function emptyForm(): PromotionForm {
  return {
    name: "", description: "", applicationMethod: "AUTOMATIC", code: "",
    discountType: "PERCENTAGE", discountValue: "10", maxDiscountAmount: "",
    minimumSubtotal: "0", minimumQuantity: "", usageLimit: "", perCustomerLimit: "",
    priority: "0", isStackable: false, startsAt: localDate(), endsAt: localDate(7),
    status: "DRAFT", productIds: [], categoryIds: [],
  };
}

function toForm(promotion: Promotion): PromotionForm {
  return {
    name: promotion.name,
    description: promotion.description ?? "",
    applicationMethod: promotion.applicationMethod,
    code: promotion.code ?? "",
    discountType: promotion.discountType,
    discountValue: promotion.discountValue == null ? "" : String(promotion.discountValue),
    maxDiscountAmount: promotion.maxDiscountAmount == null ? "" : String(promotion.maxDiscountAmount),
    minimumSubtotal: String(promotion.minimumSubtotal),
    minimumQuantity: promotion.minimumQuantity == null ? "" : String(promotion.minimumQuantity),
    usageLimit: promotion.usageLimit == null ? "" : String(promotion.usageLimit),
    perCustomerLimit: promotion.perCustomerLimit == null ? "" : String(promotion.perCustomerLimit),
    priority: String(promotion.priority),
    isStackable: promotion.isStackable,
    startsAt: dateTimeLocal(promotion.startsAt),
    endsAt: dateTimeLocal(promotion.endsAt),
    status: promotion.status,
    productIds: promotion.productTargets?.map(target => target.productId) ?? [],
    categoryIds: promotion.categoryTargets?.map(target => target.categoryId) ?? [],
  };
}

function formPayload(form: PromotionForm): PromotionInput {
  const payload: PromotionInput = {
    name: form.name.trim(),
    description: form.description.trim() || null,
    applicationMethod: form.applicationMethod,
    code: form.applicationMethod === "CODE" ? form.code.trim().toUpperCase() : null,
    discountType: form.discountType,
    discountValue: form.discountType === "FREE_DELIVERY" ? null : form.discountValue,
    maxDiscountAmount: form.discountType === "FREE_DELIVERY" || !form.maxDiscountAmount ? null : form.maxDiscountAmount,
    minimumSubtotal: form.minimumSubtotal || "0",
    minimumQuantity: form.minimumQuantity ? Number(form.minimumQuantity) : null,
    usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
    perCustomerLimit: form.perCustomerLimit ? Number(form.perCustomerLimit) : null,
    priority: Number(form.priority || 0),
    isStackable: form.isStackable,
    startsAt: new Date(form.startsAt).toISOString(),
    endsAt: new Date(form.endsAt).toISOString(),
    status: form.status,
    productIds: form.productIds,
    categoryIds: form.categoryIds,
  };
  return payload;
}

function StatusBadge({ status }: { status: PromotionStatus }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[status]}`}>{status.charAt(0) + status.slice(1).toLowerCase()}</span>;
}

function MetricCard({ label, value, hint, icon: Icon }: { label: string; value: string; hint: string; icon: typeof BadgePercent }) {
  return <div className="rounded-xl border border-border/60 bg-card p-4 shadow-sm">
    <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{label}</span><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D62F1]/10 text-[#4D91FF]"><Icon size={17}/></span></div>
    <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
  </div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block min-w-0 space-y-1.5"><span className="block text-xs font-medium">{label}</span>{children}{hint && <span className="block text-[10px] leading-4 text-muted-foreground">{hint}</span>}</label>;
}

const inputClass = "h-10 w-full min-w-0 rounded-lg border border-border/70 bg-background px-3 text-sm outline-none transition focus:border-[#0D62F1] focus:ring-2 focus:ring-[#0D62F1]/15 disabled:opacity-50";
const selectClass = inputClass;

export default function PromotionsPage() {
  const [staff, setStaff] = useState<Staff | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [form, setForm] = useState<PromotionForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [previewProductId, setPreviewProductId] = useState("");
  const [previewQuantity, setPreviewQuantity] = useState("1");
  const [previewDeliveryFee, setPreviewDeliveryFee] = useState("0");
  const [previewCode, setPreviewCode] = useState("");
  const [preview, setPreview] = useState<PromotionPreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const hasPermission = Boolean(staff?.permissions.includes("promotions.manage"));

  const loadData = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const [list, productList, categoryList] = await Promise.all([
        apiRequest<{ promotions: Promotion[] }>("/api/v1/promotions?page=1&limit=100"),
        apiRequest<{ items: CatalogProduct[] }>("/api/v1/products/admin?page=1&limit=100"),
        apiRequest<{ categories: CatalogCategory[] }>("/api/v1/categories/admin"),
      ]);
      setPromotions(list.promotions);
      setProducts(productList.items.filter(product => product.isActive));
      setCategories(categoryList.categories.filter(category => category.isActive));
      setPreviewProductId(current => current || productList.items.find(product => product.isActive)?.id || "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load promotion data.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      try {
        const result = await apiRequest<{ staff: Staff }>("/api/v1/staff-auth/me");
        if (!cancelled) setStaff(result.staff);
      } catch {
        clearStaffSession();
      }
    };
    void restore();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (hasPermission) void loadData();
  }, [hasPermission, loadData]);

  const filteredPromotions = useMemo(() => promotions.filter(promotion => {
    const matchesStatus = statusFilter === "ALL" || promotion.status === statusFilter;
    const matchesMethod = methodFilter === "ALL" || promotion.applicationMethod === methodFilter;
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || promotion.name.toLowerCase().includes(term) || (promotion.code ?? "").toLowerCase().includes(term);
    return matchesStatus && matchesMethod && matchesSearch;
  }), [promotions, statusFilter, methodFilter, search]);

  const activeCount = promotions.filter(item => item.status === "ACTIVE").length;
  const codeCount = promotions.filter(item => item.applicationMethod === "CODE" && item.status !== "ENDED").length;
  const automaticCount = promotions.filter(item => item.applicationMethod === "AUTOMATIC" && item.status !== "ENDED").length;

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginBusy(true); setError("");
    try {
      const session = await staffLogin(loginEmail, loginPassword);
      setStaff(session.staff);
      setLoginPassword("");
      if (!session.staff.permissions.includes("promotions.manage")) {
        setError("Your staff account does not have the promotions.manage permission.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign in failed.");
    } finally {
      setLoginBusy(false);
    }
  }

  function openCreate() {
    setEditing(null); setForm(emptyForm()); setError(""); setNotice(""); setFormOpen(true);
  }

  async function openEdit(promotion: Promotion) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<{ promotion: Promotion }>(`/api/v1/promotions/${promotion.id}`);
      setEditing(result.promotion);
      setForm(toForm(result.promotion));
      setFormOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this campaign.");
    } finally {
      setBusy(false);
    }
  }

  function toggleTarget(field: "productIds" | "categoryIds", id: string) {
    setForm(current => ({
      ...current,
      [field]: current[field].includes(id) ? current[field].filter(value => value !== id) : [...current[field], id],
    }));
  }

  async function savePromotion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = formPayload(form);
      if (editing) {
        await apiRequest<{ promotion: Promotion }>(`/api/v1/promotions/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        setNotice("Promotion updated successfully.");
      } else {
        await apiRequest<{ promotion: Promotion }>("/api/v1/promotions", { method: "POST", body: JSON.stringify(payload) });
        setNotice("Promotion created successfully.");
      }
      setFormOpen(false);
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this promotion.");
    } finally {
      setSaving(false);
    }
  }

  async function retirePromotion(promotion: Promotion) {
    if (!window.confirm(`Retire “${promotion.name}”? It will be ended without deleting redemption history.`)) return;
    setError(""); setNotice("");
    try {
      await apiRequest<{ promotion: Promotion }>(`/api/v1/promotions/${promotion.id}/retire`, { method: "POST" });
      setNotice(`“${promotion.name}” has been retired.`);
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not retire this promotion.");
    }
  }

  async function runPreview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!previewProductId) { setError("Choose an active product to preview."); return; }
    setPreviewBusy(true); setError("");
    try {
      const result = await apiRequest<{ preview: PromotionPreview }>("/api/v1/promotions/preview", {
        method: "POST",
        body: JSON.stringify({
          items: [{ productId: previewProductId, quantity: Number(previewQuantity) }],
          deliveryFee: previewDeliveryFee,
          ...(previewCode.trim() ? { promotionCode: previewCode.trim() } : {}),
        }),
      });
      setPreview(result.preview);
    } catch (cause) {
      setPreview(null);
      setError(cause instanceof Error ? cause.message : "Could not calculate this preview.");
    } finally {
      setPreviewBusy(false);
    }
  }

  function signOut() {
    clearStaffSession(); setStaff(null); setPromotions([]); setProducts([]); setCategories([]); setPreview(null);
  }

  if (!staff) {
    return <main className="mx-auto flex min-h-[calc(100vh-120px)] max-w-lg items-center justify-center py-10">
      <section className="w-full rounded-2xl border border-border/60 bg-card p-6 shadow-sm sm:p-8">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#0D62F1]/10 text-[#4D91FF]"><BadgePercent size={23}/></div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#4D91FF]">ClickClickBuy admin</p>
        <h1 className="mt-2 text-2xl font-semibold">Sign in to manage promotions</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Use your staff account. This area requires the <code className="rounded bg-muted px-1.5 py-0.5 text-xs">promotions.manage</code> permission.</p>
        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <Field label="Staff email"><input className={inputClass} type="email" autoComplete="username" required value={loginEmail} onChange={event=>setLoginEmail(event.target.value)} placeholder="you@company.com"/></Field>
          <Field label="Password"><input className={inputClass} type="password" autoComplete="current-password" required value={loginPassword} onChange={event=>setLoginPassword(event.target.value)} placeholder="Enter your password"/></Field>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
          <button disabled={loginBusy} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-sm font-semibold text-white transition hover:bg-[#0b55d2] disabled:opacity-60">{loginBusy&&<Loader2 className="animate-spin" size={16}/>}Sign in</button>
        </form>
        <p className="mt-4 text-[10px] leading-5 text-muted-foreground">Session credentials are kept in this browser tab and are cleared when you sign out.</p>
      </section>
    </main>;
  }

  if (!hasPermission) {
    return <main className="mx-auto max-w-3xl py-12"><div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-6"><h1 className="text-lg font-semibold">Permission required</h1><p className="mt-2 text-sm text-muted-foreground">Your staff account is signed in, but it does not have the <code>promotions.manage</code> permission.</p><button onClick={signOut} className="mt-4 rounded-lg bg-muted px-4 py-2 text-xs font-semibold">Sign out</button></div></main>;
  }

  return <main className="w-full space-y-6 pb-10">
    <header className="flex flex-wrap items-end justify-between gap-4 pt-4">
      <div><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Tag size={14}/> Pricing <span>/</span><span className="text-foreground">Promotions</span></div><h1 className="text-2xl font-semibold tracking-tight">Promotions</h1><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Create and manage automatic campaigns and promotion codes. Coupons and storefront banners remain separate.</p></div>
      <div className="flex flex-wrap items-center gap-2"><button onClick={()=>void loadData()} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border/70 bg-card px-3 text-xs font-medium hover:bg-accent disabled:opacity-50"><RefreshCw size={14} className={busy?"animate-spin":""}/>Refresh</button><button onClick={openCreate} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-xs font-semibold text-white transition hover:bg-[#0b55d2]"><Plus size={15}/>New promotion</button></div>
    </header>

    {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-xs text-destructive"><span>{error}</span><button onClick={()=>setError("")} aria-label="Dismiss error"><X size={14}/></button></div>}
    {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-600"><span>{notice}</span><button onClick={()=>setNotice("")} aria-label="Dismiss notice"><X size={14}/></button></div>}

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Total campaigns" value={String(promotions.length)} hint="Across all campaign statuses" icon={Activity}/>
      <MetricCard label="Active campaigns" value={String(activeCount)} hint="Currently marked active" icon={CheckCircle2}/>
      <MetricCard label="Automatic campaigns" value={String(automaticCount)} hint="No customer code required" icon={ShoppingBag}/>
      <MetricCard label="Code campaigns" value={String(codeCount)} hint="Customer enters a promotion code" icon={TicketPercent}/>
    </section>

    <section className="grid gap-5 2xl:grid-cols-[minmax(0,1.5fr)_minmax(330px,0.8fr)]">
      <div className="min-w-0 rounded-xl border border-border/60 bg-card shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div><h2 className="text-sm font-semibold">Campaign library</h2><p className="mt-1 text-xs text-muted-foreground">Review campaign status, eligibility and redemption activity.</p></div>
          <span className="text-[10px] text-muted-foreground">{filteredPromotions.length} results</span>
        </div>
        <div className="flex flex-col gap-2 border-y border-border/50 p-3 md:flex-row">
          <div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search campaign name or code" className="h-10 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-[#0D62F1]/30"/></div>
          <select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)} className={`${selectClass} md:w-40`}><option value="ALL">All statuses</option>{STATUSES.map(status=><option key={status} value={status}>{status.charAt(0)+status.slice(1).toLowerCase()}</option>)}</select>
          <select value={methodFilter} onChange={event=>setMethodFilter(event.target.value)} className={`${selectClass} md:w-40`}><option value="ALL">All methods</option><option value="AUTOMATIC">Automatic</option><option value="CODE">Code-based</option></select>
        </div>
        {busy ? <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground"><Loader2 className="animate-spin" size={16}/>Loading campaigns…</div> : filteredPromotions.length===0 ? <div className="px-5 py-14 text-center"><BadgePercent size={26} className="mx-auto text-muted-foreground/50"/><p className="mt-3 text-sm font-semibold">No campaigns found</p><p className="mt-1 text-xs text-muted-foreground">{promotions.length?"Try another filter or search term.":"Create your first campaign to get started."}</p><button onClick={openCreate} className="mt-4 rounded-lg bg-[#0D62F1] px-4 py-2 text-xs font-semibold text-white">Create promotion</button></div> :
          <div className="divide-y divide-border/50">{filteredPromotions.map(promotion=><article key={promotion.id} className="p-4 transition-colors hover:bg-muted/20">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{promotion.name}</h3><StatusBadge status={promotion.status}/><span className="rounded-full bg-muted px-2.5 py-1 text-[10px] text-muted-foreground">{promotion.applicationMethod==="AUTOMATIC"?"Automatic":"Code-based"}</span></div>
                <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{promotion.description || (promotion.code ? `Code: ${promotion.code}` : "No description added")}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2"><button onClick={()=>openEdit(promotion)} disabled={promotion.status==="ENDED"} className="rounded-lg border border-border/70 px-3 py-2 text-[11px] font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40">Edit</button>{promotion.status!=="ENDED"&&<button onClick={()=>void retirePromotion(promotion)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Archive size={13}/>Retire</button>}</div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><p className="text-[10px] text-muted-foreground">Offer</p><p className="mt-1 text-xs font-semibold">{promotion.discountType==="FREE_DELIVERY"?"Free delivery":promotion.discountType==="PERCENTAGE"?`${promotion.discountValue}% off`:`${money(promotion.discountValue)} off`}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Minimum spend</p><p className="mt-1 text-xs font-semibold">{money(promotion.minimumSubtotal)}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Redemptions</p><p className="mt-1 text-xs font-semibold">{promotion._count?.redemptions ?? 0}{promotion.usageLimit? ` / ${promotion.usageLimit}`:""}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Schedule</p><p className="mt-1 text-xs font-semibold">{new Date(promotion.startsAt).toLocaleDateString("en-NG",{day:"2-digit",month:"short"})} – {new Date(promotion.endsAt).toLocaleDateString("en-NG",{day:"2-digit",month:"short"})}</p></div>
            </div>
            {(promotion._count?.productTargets || promotion._count?.categoryTargets) ? <p className="mt-3 text-[10px] text-muted-foreground">Targets {(promotion._count?.productTargets ?? 0)} product(s) and {(promotion._count?.categoryTargets ?? 0)} categor(ies)</p> : <p className="mt-3 text-[10px] text-muted-foreground">Applies to all eligible products</p>}
          </article>)}</div>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-3"><span className="text-[10px] text-muted-foreground">Showing {filteredPromotions.length} of {promotions.length} campaigns</span><span className="text-[10px] text-muted-foreground">Sorted by priority on checkout</span></div>
      </div>

      <aside className="min-w-0 rounded-xl border border-border/60 bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold">Promotion preview</h2><p className="mt-1 text-xs text-muted-foreground">Estimate campaign discounts for a sample cart.</p></div><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500"><CircleDollarSign size={17}/></span></div>
        <form onSubmit={runPreview} className="mt-5 space-y-3">
          <Field label="Active product"><select required value={previewProductId} onChange={event=>setPreviewProductId(event.target.value)} className={selectClass}><option value="">Choose a product</option>{products.map(product=><option key={product.id} value={product.id}>{product.name} · {money(product.basePrice)}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Quantity"><input type="number" min="1" max="1000" required value={previewQuantity} onChange={event=>setPreviewQuantity(event.target.value)} className={inputClass}/></Field><Field label="Delivery fee"><input type="number" min="0" step="0.01" required value={previewDeliveryFee} onChange={event=>setPreviewDeliveryFee(event.target.value)} className={inputClass}/></Field></div>
          <Field label="Promotion code (optional)"><input value={previewCode} onChange={event=>setPreviewCode(event.target.value)} placeholder="Enter code campaign" className={inputClass}/></Field>
          <button disabled={previewBusy||!products.length} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#0D62F1]/30 bg-[#0D62F1]/5 text-xs font-semibold text-[#4D91FF] hover:bg-[#0D62F1]/10 disabled:opacity-50">{previewBusy?<Loader2 size={14} className="animate-spin"/>:<Activity size={14}/>}Calculate preview</button>
        </form>
        {preview&&<div className="mt-5 space-y-3 rounded-xl bg-muted/50 p-3">
          <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Subtotal</span><strong>{money(preview.subtotal)}</strong></div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Product discounts</span><strong className="text-emerald-500">−{money(preview.discountAmount)}</strong></div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Delivery after discount</span><strong>{money(preview.payableDeliveryFee)}</strong></div>
          <div className="flex items-center justify-between border-t border-border/60 pt-3"><span className="text-xs font-semibold">Estimated total</span><strong className="text-lg">{money(preview.totalAmount)}</strong></div>
          {preview.appliedPromotions.length>0?<div className="space-y-1 border-t border-border/60 pt-3">{preview.appliedPromotions.map(item=><p key={item.id} className="text-[10px] text-emerald-600">Applied: {item.name}</p>)}</div>:<p className="text-[10px] text-muted-foreground">No campaign discount applied to this sample cart.</p>}
          <p className="text-[10px] leading-4 text-muted-foreground">{preview.note}</p>
        </div>}
        {!preview&&<div className="mt-5 rounded-lg border border-dashed border-border/70 p-4 text-center"><Truck size={19} className="mx-auto text-muted-foreground/60"/><p className="mt-2 text-xs text-muted-foreground">Your calculated discount and payable total will appear here.</p></div>}
      </aside>
    </section>

    {formOpen&&<div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/65 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-labelledby="promotion-form-title" onMouseDown={event=>{if(event.target===event.currentTarget)setFormOpen(false);}}>
      <form onSubmit={savePromotion} className="my-4 w-full max-w-4xl overflow-hidden rounded-2xl border border-border/60 bg-background shadow-2xl sm:my-8">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border/60 bg-background/95 p-5 backdrop-blur"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-[#4D91FF]">Campaign setup</p><h2 id="promotion-form-title" className="mt-1 text-lg font-semibold">{editing?"Edit promotion":"Create promotion"}</h2><p className="mt-1 text-xs text-muted-foreground">Configure the offer, audience, schedule and checkout rules.</p></div><button type="button" onClick={()=>setFormOpen(false)} aria-label="Close" className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X size={17}/></button></div>
        <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)]">
          <div className="space-y-5">
            <section className="space-y-3"><h3 className="text-xs font-semibold">Campaign details</h3><Field label="Campaign name"><input required minLength={2} maxLength={120} value={form.name} onChange={event=>setForm({...form,name:event.target.value})} className={inputClass} placeholder="e.g. Weekend savings"/></Field><Field label="Description"><textarea maxLength={1000} rows={2} value={form.description} onChange={event=>setForm({...form,description:event.target.value})} className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm outline-none focus:border-[#0D62F1]" placeholder="Describe what this campaign offers"/></Field>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Application method"><select value={form.applicationMethod} onChange={event=>setForm({...form,applicationMethod:event.target.value as PromotionMethod})} className={selectClass}><option value="AUTOMATIC">Automatic</option><option value="CODE">Promotion code</option></select></Field>{form.applicationMethod==="CODE"&&<Field label="Promotion code"><input required minLength={3} maxLength={40} pattern="[A-Za-z0-9_-]+" value={form.code} onChange={event=>setForm({...form,code:event.target.value.toUpperCase()})} className={inputClass} placeholder="SAVE20"/></Field>}</div>
            </section>
            <section className="space-y-3 border-t border-border/50 pt-5"><h3 className="text-xs font-semibold">Discount and eligibility</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="Discount type"><select value={form.discountType} onChange={event=>setForm({...form,discountType:event.target.value as PromotionDiscountType,discountValue:event.target.value==="FREE_DELIVERY"?"":form.discountValue,maxDiscountAmount:event.target.value==="FREE_DELIVERY"?"":form.maxDiscountAmount})} className={selectClass}><option value="PERCENTAGE">Percentage discount</option><option value="FIXED_AMOUNT">Fixed amount</option><option value="FREE_DELIVERY">Free delivery</option></select></Field>{form.discountType!=="FREE_DELIVERY"&&<Field label={form.discountType==="PERCENTAGE"?"Discount percentage":"Discount amount (NGN)"}><input required type="number" min="0.01" max={form.discountType==="PERCENTAGE"?"100":undefined} step="0.01" value={form.discountValue} onChange={event=>setForm({...form,discountValue:event.target.value})} className={inputClass}/></Field>}</div>
              {form.discountType!=="FREE_DELIVERY"&&<Field label="Maximum discount (NGN)" hint="Optional cap for percentage and fixed discounts."><input type="number" min="0.01" step="0.01" value={form.maxDiscountAmount} onChange={event=>setForm({...form,maxDiscountAmount:event.target.value})} className={inputClass} placeholder="No cap"/></Field>}
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Minimum cart subtotal (NGN)"><input required type="number" min="0" step="0.01" value={form.minimumSubtotal} onChange={event=>setForm({...form,minimumSubtotal:event.target.value})} className={inputClass}/></Field><Field label="Minimum eligible quantity"><input type="number" min="1" step="1" value={form.minimumQuantity} onChange={event=>setForm({...form,minimumQuantity:event.target.value})} className={inputClass} placeholder="No minimum"/></Field></div>
            </section>
            <section className="space-y-3 border-t border-border/50 pt-5"><h3 className="text-xs font-semibold">Target audience</h3><p className="text-[10px] leading-4 text-muted-foreground">Leave both lists empty to apply this campaign to all products. If targets are selected, a product or its category can qualify.</p>
              <Field label={`Categories (${form.categoryIds.length} selected)`}><div className="max-h-36 space-y-2 overflow-y-auto rounded-lg border border-border/60 p-3">{categories.length?categories.map(category=><label key={category.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.categoryIds.includes(category.id)} onChange={()=>toggleTarget("categoryIds",category.id)} className="h-4 w-4 accent-[#0D62F1]"/><span>{category.name}</span></label>):<p className="text-xs text-muted-foreground">No active categories available.</p>}</div></Field>
              <Field label={`Products (${form.productIds.length} selected)`}><div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border border-border/60 p-3">{products.length?products.map(product=><label key={product.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.productIds.includes(product.id)} onChange={()=>toggleTarget("productIds",product.id)} className="h-4 w-4 accent-[#0D62F1]"/><span className="min-w-0 flex-1 truncate">{product.name}</span><span className="text-[10px] text-muted-foreground">{money(product.basePrice)}</span></label>):<p className="text-xs text-muted-foreground">No active products available.</p>}</div></Field>
            </section>
          </div>
          <div className="space-y-5">
            <section className="space-y-3"><h3 className="text-xs font-semibold">Schedule and status</h3><Field label="Starts at"><input required type="datetime-local" value={form.startsAt} onChange={event=>setForm({...form,startsAt:event.target.value})} className={inputClass}/></Field><Field label="Ends at"><input required type="datetime-local" min={form.startsAt} value={form.endsAt} onChange={event=>setForm({...form,endsAt:event.target.value})} className={inputClass}/></Field><Field label="Campaign status"><select value={form.status} onChange={event=>setForm({...form,status:event.target.value as PromotionStatus})} className={selectClass}>{STATUSES.filter(status=>status!=="ENDED").map(status=><option key={status} value={status}>{status.charAt(0)+status.slice(1).toLowerCase()}</option>)}</select></Field><p className="rounded-lg bg-muted/60 p-3 text-[10px] leading-4 text-muted-foreground">A campaign is only eligible at checkout while its status is Active and the current time falls inside its schedule.</p></section>
            <section className="space-y-3 border-t border-border/50 pt-5"><h3 className="text-xs font-semibold">Usage controls</h3><Field label="Global usage limit"><input type="number" min="1" step="1" value={form.usageLimit} onChange={event=>setForm({...form,usageLimit:event.target.value})} className={inputClass} placeholder="Unlimited"/></Field><Field label="Per-customer limit"><input type="number" min="1" step="1" value={form.perCustomerLimit} onChange={event=>setForm({...form,perCustomerLimit:event.target.value})} className={inputClass} placeholder="Unlimited"/></Field><Field label="Priority" hint="Higher priority campaigns are considered first at checkout."><input type="number" min="-1000" max="1000" step="1" value={form.priority} onChange={event=>setForm({...form,priority:event.target.value})} className={inputClass}/></Field><label className="flex items-start gap-3 rounded-lg border border-border/60 p-3"><input type="checkbox" checked={form.isStackable} onChange={event=>setForm({...form,isStackable:event.target.checked})} className="mt-0.5 h-4 w-4 accent-[#0D62F1]"/><span><span className="block text-xs font-medium">Allow stacking</span><span className="mt-1 block text-[10px] leading-4 text-muted-foreground">Checkout may continue to consider lower-priority campaigns after applying this one.</span></span></label></section>
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-border/60 bg-muted/20 p-4 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setFormOpen(false)} className="h-10 rounded-lg px-4 text-xs font-medium hover:bg-muted">Cancel</button><button disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0D62F1] px-5 text-xs font-semibold text-white hover:bg-[#0b55d2] disabled:opacity-60">{saving&&<Loader2 size={14} className="animate-spin" />}{editing?"Save changes":"Create campaign"}</button></div>
      </form>
    </div>}
  </main>;
}
