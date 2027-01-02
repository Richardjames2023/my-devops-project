"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Archive, BadgePercent, CheckCircle2, CircleDollarSign, Loader2,
  Plus, RefreshCw, Search,
  ShoppingBag, Tag, TicketPercent, Truck, X, CalendarDays, Clock,
} from "lucide-react";
import {
  dateTimeLocal, money,
  type CatalogCategory, type CatalogProduct, type Promotion, type PromotionDiscountType,
  type PromotionInput, type PromotionMethod, type PromotionPreview, type PromotionStatus,
} from "@/lib/promotions-api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format } from "date-fns";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useStaffSession } from "@/lib/staff-session";

type PromotionForm = {
  name: string; description: string; applicationMethod: PromotionMethod; code: string;
  discountType: PromotionDiscountType; discountValue: string; maxDiscountAmount: string;
  minimumSubtotal: string; minimumQuantity: string; usageLimit: string; perCustomerLimit: string;
  priority: string; isFeatured: boolean; storefrontPriority: string;
  isStackable: boolean; startsAt: string; endsAt: string; status: PromotionStatus;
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
    priority: "0", isFeatured: false, storefrontPriority: "0",
    isStackable: false, startsAt: localDate(), endsAt: localDate(7),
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
    isFeatured: promotion.isFeatured,
    storefrontPriority: String(promotion.storefrontPriority),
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
    isFeatured: form.isFeatured,
    storefrontPriority: Number(form.storefrontPriority || 0),
    isStackable: form.isStackable,
    startsAt: new Date(form.startsAt).toISOString(),
    endsAt: new Date(form.endsAt).toISOString(),
    status: form.status,
    productIds: form.productIds,
    categoryIds: form.categoryIds,
  };
  return payload;
}

function StyledSelect({ value, onChange, options, className = "", placeholder }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; className?: string; placeholder?: string }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger className={`h-10 w-full rounded-lg border-0 bg-muted/55 text-xs shadow-none transition-colors hover:bg-muted focus:ring-2 focus:ring-[#0D62F1]/25 ${className}`}><SelectValue placeholder={placeholder} /></SelectTrigger><SelectContent className="rounded-xl border-0 shadow-xl">{options.filter(option => option.value !== "").map(option=><SelectItem key={option.value} value={option.value} className="rounded-lg text-xs">{option.label}</SelectItem>)}</SelectContent></Select>;
}

function DateTimePicker({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const selectedDate = value ? new Date(value) : new Date();
  const validDate = Number.isNaN(selectedDate.getTime()) ? new Date() : selectedDate;
  const timeValue = value ? value.slice(11, 16) : "09:00";
  function updateDate(date?: Date) {
    if (!date) return;
    const [hours, minutes] = timeValue.split(":").map(Number);
    date.setHours(hours || 0, minutes || 0, 0, 0);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    onChange(local.toISOString().slice(0, 16));
  }
  function updateTime(time: string) {
    const [hours, minutes] = time.split(":").map(Number);
    const next = new Date(validDate);
    next.setHours(hours || 0, minutes || 0, 0, 0);
    const local = new Date(next.getTime() - next.getTimezoneOffset() * 60_000);
    onChange(local.toISOString().slice(0, 16));
  }
  return <div className="space-y-1.5"><span className="block text-xs font-medium">{label}</span><div className="flex gap-2">
    <Popover><PopoverTrigger asChild><button type="button" className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg bg-muted/55 px-3 text-left text-xs transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-[#0D62F1]/30"><CalendarDays size={14} className="shrink-0 text-muted-foreground"/><span className="truncate">{format(validDate, "dd MMM yyyy")}</span></button></PopoverTrigger><PopoverContent align="start" className="w-auto rounded-xl border-0 p-2 shadow-xl"><Calendar mode="single" selected={validDate} onSelect={updateDate} initialFocus/></PopoverContent></Popover>
    <label className="flex h-10 w-28 shrink-0 items-center gap-2 rounded-lg bg-muted/55 px-3 transition-colors focus-within:ring-2 focus-within:ring-[#0D62F1]/30"><Clock size={14} className="shrink-0 text-muted-foreground"/><input aria-label={label + " time"} type="time" value={timeValue} onChange={event=>updateTime(event.target.value)} className="min-w-0 w-full bg-transparent text-xs outline-none"/></label>
  </div></div>;
}

function StatusBadge({ status }: { status: PromotionStatus }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[status]}`}>{status.charAt(0) + status.slice(1).toLowerCase()}</span>;
}

function MetricCard({ label, value, hint, icon: Icon }: { label: string; value: string; hint: string; icon: typeof BadgePercent }) {
  return <div className="rounded-xl border-0 bg-card p-4 shadow-sm">
    <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{label}</span><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0D62F1]/10 text-[#4D91FF]"><Icon size={17}/></span></div>
    <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
  </div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block min-w-0 space-y-1.5"><span className="block text-xs font-medium">{label}</span>{children}{hint && <span className="block text-[10px] leading-4 text-muted-foreground">{hint}</span>}</label>;
}

const inputClass = "h-10 w-full min-w-0 rounded-lg border border-border/70 bg-muted/55 px-3 text-sm text-foreground placeholder:text-muted-foreground/80 outline-none transition focus:border-[#0D62F1] focus:bg-muted/70 focus:ring-2 focus:ring-[#0D62F1]/20 disabled:opacity-50";

export default function PromotionsPage() {
  const { request } = useStaffSession();
  const staffApiRequest = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await request(path, init);
    const payload = await response.json().catch(() => ({})) as { message?: string; error?: string };
    if (!response.ok) {
      throw new Error(payload.message || payload.error || `Request failed (${response.status})`);
    }
    return payload as T;
  }, [request]);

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
  const [formStep, setFormStep] = useState(1);
  const [formError, setFormError] = useState("");
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [form, setForm] = useState<PromotionForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [previewProductId, setPreviewProductId] = useState("");
  const [previewQuantity, setPreviewQuantity] = useState("1");
  const [previewDeliveryFee, setPreviewDeliveryFee] = useState("0");
  const [previewCode, setPreviewCode] = useState("");
  const [preview, setPreview] = useState<PromotionPreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const loadData = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const [list, productList, categoryList] = await Promise.all([
        staffApiRequest<{ promotions: Promotion[] }>("/api/v1/promotions?page=1&limit=100"),
        staffApiRequest<{ items: CatalogProduct[] }>("/api/v1/products/admin?page=1&limit=100"),
        staffApiRequest<{ categories: CatalogCategory[] }>("/api/v1/categories/admin"),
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
  }, [staffApiRequest]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    if (formError) setFormError("");
  }, [form]);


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



  function openCreate() {
    setEditing(null); setForm(emptyForm()); setFormStep(1); setFormError(""); setError(""); setNotice(""); setFormOpen(true);
  }

  async function openEdit(promotion: Promotion) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await staffApiRequest<{ promotion: Promotion }>(`/api/v1/promotions/${promotion.id}`);
      setEditing(result.promotion);
      setForm(toForm(result.promotion));
      setFormStep(1);
      setFormError("");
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
    setError(""); setNotice("");
    if (form.name.trim().length < 2) { setFormStep(1); setFormError("Enter a campaign name with at least 2 characters."); return; }
    if (form.applicationMethod === "CODE" && !/^[A-Z0-9_-]{3,40}$/.test(form.code.trim().toUpperCase())) { setFormStep(1); setFormError("Enter a valid promotion code (3–40 letters, numbers, underscores or hyphens)."); return; }
    if (form.discountType !== "FREE_DELIVERY" && (!(Number(form.discountValue) > 0) || (form.discountType === "PERCENTAGE" && Number(form.discountValue) > 100))) { setFormStep(1); setFormError("Enter a valid discount value."); return; }
    if (!form.startsAt || !form.endsAt || new Date(form.endsAt) <= new Date(form.startsAt)) { setFormStep(3); setFormError("The campaign end date and time must be after the start date and time."); return; }
    setSaving(true);
    try {
      const payload = formPayload(form);
      if (editing) {
        await staffApiRequest<{ promotion: Promotion }>(`/api/v1/promotions/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        setNotice("Promotion updated successfully.");
      } else {
        await staffApiRequest<{ promotion: Promotion }>("/api/v1/promotions", { method: "POST", body: JSON.stringify(payload) });
        setNotice("Promotion created successfully.");
      }
      setFormOpen(false);
      await loadData();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Could not save this promotion.");
    } finally {
      setSaving(false);
    }
  }

  async function retirePromotion(promotion: Promotion) {
    if (!window.confirm(`Retire “${promotion.name}”? It will be ended without deleting redemption history.`)) return;
    setError(""); setNotice("");
    try {
      await staffApiRequest<{ promotion: Promotion }>(`/api/v1/promotions/${promotion.id}/retire`, { method: "POST" });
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
      const result = await staffApiRequest<{ preview: PromotionPreview }>("/api/v1/promotions/preview", {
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



  return <main className="w-full space-y-6 pb-10">
    <header className="flex flex-wrap items-end justify-between gap-4 pt-4">
      <div><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Tag size={14}/> Pricing <span>/</span><span className="text-foreground">Promotions</span></div><h1 className="text-2xl font-semibold tracking-tight">Promotions</h1><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Create and manage automatic campaigns and promotion codes. Coupons and storefront banners remain separate.</p></div>
      <div className="flex flex-wrap items-center gap-2"><button onClick={()=>void loadData()} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg border-0 bg-card px-3 text-xs font-medium hover:bg-accent disabled:opacity-50"><RefreshCw size={14} className={busy?"animate-spin":""}/>Refresh</button><button onClick={openCreate} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-xs font-semibold text-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#0b55d2] active:translate-y-0"><Plus size={15}/>New promotion</button></div>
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
      <div className="min-w-0 rounded-xl border-0 bg-card shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div><h2 className="text-sm font-semibold">Campaign library</h2><p className="mt-1 text-xs text-muted-foreground">Review campaign status, eligibility and redemption activity.</p></div>
          <span className="text-[10px] text-muted-foreground">{filteredPromotions.length} results</span>
        </div>
        <div className="flex flex-col gap-2 border-y border-transparent p-3 md:flex-row">
          <div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search campaign name or code" className="h-10 w-full rounded-lg bg-muted/60 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-[#0D62F1]/30"/></div>
          <StyledSelect value={statusFilter} onChange={setStatusFilter} className="md:w-40" options={[{value:"ALL",label:"All statuses"},...STATUSES.map(status=>({value:status,label:status.charAt(0)+status.slice(1).toLowerCase()}))]}/>
          <StyledSelect value={methodFilter} onChange={setMethodFilter} className="md:w-40" options={[{value:"ALL",label:"All methods"},{value:"AUTOMATIC",label:"Automatic"},{value:"CODE",label:"Code-based"}]}/>
        </div>
        {busy ? <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground"><Loader2 className="animate-spin" size={16}/>Loading campaigns…</div> : filteredPromotions.length===0 ? <div className="px-5 py-14 text-center"><BadgePercent size={26} className="mx-auto text-muted-foreground/50"/><p className="mt-3 text-sm font-semibold">No campaigns found</p><p className="mt-1 text-xs text-muted-foreground">{promotions.length?"Try another filter or search term.":"Create your first campaign to get started."}</p><button onClick={openCreate} className="mt-4 rounded-lg bg-[#0D62F1] px-4 py-2 text-xs font-semibold text-white">Create promotion</button></div> :
          <div className="divide-y divide-border/50">{filteredPromotions.map(promotion=><article key={promotion.id} className="p-4 transition-all duration-200 ease-out hover:bg-muted/35">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{promotion.name}</h3><StatusBadge status={promotion.status}/><span className="rounded-full bg-muted px-2.5 py-1 text-[10px] text-muted-foreground">{promotion.applicationMethod==="AUTOMATIC"?"Automatic":"Code-based"}</span></div>
                <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{promotion.description || (promotion.code ? `Code: ${promotion.code}` : "No description added")}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2"><button onClick={()=>openEdit(promotion)} disabled={promotion.status==="ENDED"} className="rounded-lg border-0 px-3 py-2 text-[11px] font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40">Edit</button>{promotion.status!=="ENDED"&&<button onClick={()=>void retirePromotion(promotion)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Archive size={13}/>Retire</button>}</div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><p className="text-[10px] text-muted-foreground">Offer</p><p className="mt-1 text-xs font-semibold">{promotion.discountType==="FREE_DELIVERY"?"Free delivery":promotion.discountType==="PERCENTAGE"?`${promotion.discountValue}% off`:`${money(promotion.discountValue)} off`}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Minimum spend</p><p className="mt-1 text-xs font-semibold">{money(promotion.minimumSubtotal)}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Redemptions</p><p className="mt-1 text-xs font-semibold">{promotion._count?.redemptions ?? 0}{promotion.usageLimit? ` / ${promotion.usageLimit}`:""}</p></div>
              <div><p className="text-[10px] text-muted-foreground">Schedule</p><p className="mt-1 text-xs font-semibold">{new Date(promotion.startsAt).toLocaleDateString("en-NG",{day:"2-digit",month:"short"})} – {new Date(promotion.endsAt).toLocaleDateString("en-NG",{day:"2-digit",month:"short"})}</p></div>
            </div>
            {(promotion._count?.productTargets || promotion._count?.categoryTargets) ? <p className="mt-3 text-[10px] text-muted-foreground">Targets {(promotion._count?.productTargets ?? 0)} product(s) and {(promotion._count?.categoryTargets ?? 0)} categor(ies)</p> : <p className="mt-3 text-[10px] text-muted-foreground">Applies to all eligible products</p>}
          </article>)}</div>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-transparent px-4 py-3"><span className="text-[10px] text-muted-foreground">Showing {filteredPromotions.length} of {promotions.length} campaigns</span><span className="text-[10px] text-muted-foreground">Sorted by priority on checkout</span></div>
      </div>

      <aside className="min-w-0 rounded-xl border-0 bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold">Promotion preview</h2><p className="mt-1 text-xs text-muted-foreground">Estimate campaign discounts for a sample cart.</p></div><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500"><CircleDollarSign size={17}/></span></div>
        <form onSubmit={runPreview} className="mt-5 space-y-3">
          <Field label="Active product"><StyledSelect value={previewProductId} onChange={setPreviewProductId} placeholder="Choose a product" options={products.map(product=>({value:product.id,label:`${product.name} · ${money(product.basePrice)}`}))}/></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Quantity"><input type="number" min="1" max="1000" required value={previewQuantity} onChange={event=>setPreviewQuantity(event.target.value)} className={inputClass}/></Field><Field label="Delivery fee"><input type="number" min="0" step="0.01" required value={previewDeliveryFee} onChange={event=>setPreviewDeliveryFee(event.target.value)} className={inputClass}/></Field></div>
          <Field label="Promotion code (optional)"><input value={previewCode} onChange={event=>setPreviewCode(event.target.value)} placeholder="Enter code campaign" className={inputClass}/></Field>
          <button disabled={previewBusy||!products.length} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#0D62F1]/30 bg-[#0D62F1]/5 text-xs font-semibold text-[#4D91FF] hover:bg-[#0D62F1]/10 disabled:opacity-50">{previewBusy?<Loader2 size={14} className="animate-spin"/>:<Activity size={14}/>}Calculate preview</button>
        </form>
        {preview&&<div className="mt-5 space-y-3 rounded-xl bg-muted/50 p-3">
          <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Subtotal</span><strong>{money(preview.subtotal)}</strong></div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Product discounts</span><strong className="text-emerald-500">−{money(preview.discountAmount)}</strong></div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Delivery after discount</span><strong>{money(preview.payableDeliveryFee)}</strong></div>
          <div className="flex items-center justify-between border-t border-transparent pt-3"><span className="text-xs font-semibold">Estimated total</span><strong className="text-lg">{money(preview.totalAmount)}</strong></div>
          {preview.appliedPromotions.length>0?<div className="space-y-1 border-t border-transparent pt-3">{preview.appliedPromotions.map(item=><p key={item.id} className="text-[10px] text-emerald-600">Applied: {item.name}</p>)}</div>:<p className="text-[10px] text-muted-foreground">No campaign discount applied to this sample cart.</p>}
          <p className="text-[10px] leading-4 text-muted-foreground">{preview.note}</p>
        </div>}
        {!preview&&<div className="mt-5 rounded-lg border border-dashed border-transparent p-4 text-center"><Truck size={19} className="mx-auto text-muted-foreground/60"/><p className="mt-2 text-xs text-muted-foreground">Your calculated discount and payable total will appear here.</p></div>}
      </aside>
    </section>

    {formOpen&&<Sheet open={formOpen} onOpenChange={setFormOpen}><SheetContent side="right" className="right-3 top-3 bottom-3 h-auto w-[min(calc(100vw-1.5rem),48rem)] max-w-none gap-0 overflow-hidden rounded-xl border-0 bg-card p-0 shadow-2xl sm:right-4 sm:top-4 sm:bottom-4 sm:w-[min(calc(100vw-2rem),48rem)]">
      <form onSubmit={savePromotion} className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-card">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border/70 bg-card p-5"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-[#4D91FF]">Campaign setup</p><h2 id="promotion-form-title" className="mt-1 text-lg font-semibold">{editing?"Edit promotion":"Create promotion"}</h2><p className="mt-1 text-xs text-muted-foreground">Configure the offer, audience, schedule and checkout rules.</p></div></div>
        <div className="border-b border-border/70 bg-muted/15 px-5 py-4">
          <div className="grid grid-cols-4 gap-2">
            {[
              { number: 1, label: "Offer" },
              { number: 2, label: "Audience" },
              { number: 3, label: "Schedule" },
              { number: 4, label: "Review" },
            ].map(item => (
              <button key={item.number} type="button" onClick={() => { setFormStep(item.number); setFormError(""); }} className={`min-w-0 border-t-2 pt-2 text-left transition-colors ${formStep >= item.number ? "border-[#0D62F1] text-foreground" : "border-muted text-muted-foreground"}`}>
                <span className="block text-[10px] font-semibold">{String(item.number).padStart(2, "0")}</span>
                <span className="mt-1 block truncate text-[11px] font-medium">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
          {formError && <div role="alert" className="mb-5 flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"><span className="min-w-0 flex-1">{formError}</span><button type="button" onClick={() => setFormError("")} aria-label="Dismiss validation message" className="shrink-0 rounded p-0.5 text-destructive/80 transition hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"><X size={14}/></button></div>}
          {formStep === 1 && <div className="mx-auto max-w-2xl space-y-6">
            <div><h3 className="text-sm font-semibold">Define the offer</h3><p className="mt-1 text-xs text-muted-foreground">Give the campaign a name and choose how customers receive the discount.</p></div>
            <section className="space-y-4">
              <Field label="Campaign name"><input required minLength={2} maxLength={120} value={form.name} onChange={event=>setForm({...form,name:event.target.value})} className={inputClass} placeholder="e.g. Weekend savings"/></Field>
              <Field label="Description"><textarea maxLength={1000} rows={3} value={form.description} onChange={event=>setForm({...form,description:event.target.value})} className="w-full rounded-lg border border-border/70 bg-muted/55 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/80 outline-none focus:border-[#0D62F1] focus:bg-muted/70 focus:ring-2 focus:ring-[#0D62F1]/20" placeholder="Describe what this campaign offers"/></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Application method"><StyledSelect value={form.applicationMethod} onChange={value=>setForm({...form,applicationMethod:value as PromotionMethod})} options={[{value:"AUTOMATIC",label:"Automatic"},{value:"CODE",label:"Promotion code"}]}/></Field>
                {form.applicationMethod==="CODE"&&<Field label="Promotion code"><input required minLength={3} maxLength={40} pattern="[A-Za-z0-9_-]+" value={form.code} onChange={event=>setForm({...form,code:event.target.value.toUpperCase()})} className={inputClass} placeholder="SAVE20"/></Field>}
              </div>
            </section>
            <section className="space-y-4 border-t border-border/60 pt-5">
              <h3 className="text-xs font-semibold">Discount</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Discount type"><StyledSelect value={form.discountType} onChange={value=>setForm({...form,discountType:value as PromotionDiscountType,discountValue:value==="FREE_DELIVERY"?"":form.discountValue,maxDiscountAmount:value==="FREE_DELIVERY"?"":form.maxDiscountAmount})} options={[{value:"PERCENTAGE",label:"Percentage discount"},{value:"FIXED_AMOUNT",label:"Fixed amount"},{value:"FREE_DELIVERY",label:"Free delivery"}]}/></Field>
                {form.discountType!=="FREE_DELIVERY"&&<Field label={form.discountType==="PERCENTAGE"?"Discount percentage":"Discount amount (NGN)"}><input required type="number" min="0.01" max={form.discountType==="PERCENTAGE"?"100":undefined} step="0.01" value={form.discountValue} onChange={event=>setForm({...form,discountValue:event.target.value})} className={inputClass}/></Field>}
              </div>
              {form.discountType!=="FREE_DELIVERY"&&<Field label="Maximum discount (NGN)" hint="Optional cap for percentage and fixed discounts."><input type="number" min="0.01" step="0.01" value={form.maxDiscountAmount} onChange={event=>setForm({...form,maxDiscountAmount:event.target.value})} className={inputClass} placeholder="No cap"/></Field>}
            </section>
          </div>}
          {formStep === 2 && <div className="mx-auto max-w-2xl space-y-6">
            <div><h3 className="text-sm font-semibold">Choose who qualifies</h3><p className="mt-1 text-xs text-muted-foreground">Select products or categories, then set any minimum purchase requirements.</p></div>
            <p className="rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">Leave both target lists empty to apply this campaign to all eligible products. If targets are selected, a product or its category can qualify.</p>
            <section className="space-y-2"><h3 className="text-xs font-semibold">Categories ({form.categoryIds.length} selected)</h3><div className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-muted/30 p-3">{categories.length?categories.map(category=><label key={category.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-xs hover:bg-muted"><input type="checkbox" checked={form.categoryIds.includes(category.id)} onChange={()=>toggleTarget("categoryIds",category.id)} className="h-4 w-4 accent-[#0D62F1]"/><span>{category.name}</span></label>):<p className="px-2 py-3 text-xs text-muted-foreground">No active categories available.</p>}</div></section>
            <section className="space-y-2"><h3 className="text-xs font-semibold">Products ({form.productIds.length} selected)</h3><div className="max-h-56 space-y-1 overflow-y-auto rounded-lg bg-muted/30 p-3">{products.length?products.map(product=><label key={product.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-xs hover:bg-muted"><input type="checkbox" checked={form.productIds.includes(product.id)} onChange={()=>toggleTarget("productIds",product.id)} className="h-4 w-4 accent-[#0D62F1]"/><span className="min-w-0 flex-1 truncate">{product.name}</span><span className="text-[10px] text-muted-foreground">{money(product.basePrice)}</span></label>):<p className="px-2 py-3 text-xs text-muted-foreground">No active products available.</p>}</div></section>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Minimum cart subtotal (NGN)"><input required type="number" min="0" step="0.01" value={form.minimumSubtotal} onChange={event=>setForm({...form,minimumSubtotal:event.target.value})} className={inputClass}/></Field><Field label="Minimum eligible quantity"><input type="number" min="1" step="1" value={form.minimumQuantity} onChange={event=>setForm({...form,minimumQuantity:event.target.value})} className={inputClass} placeholder="No minimum"/></Field></div>
          </div>}
          {formStep === 3 && <div className="mx-auto max-w-2xl space-y-6">
            <div><h3 className="text-sm font-semibold">Set campaign timing and limits</h3><p className="mt-1 text-xs text-muted-foreground">Choose when the campaign is available and control its usage.</p></div>
            <section className="space-y-4"><h3 className="text-xs font-semibold">Schedule and status</h3><div className="grid gap-4 sm:grid-cols-2"><DateTimePicker label="Starts at" value={form.startsAt} onChange={value=>setForm({...form,startsAt:value})}/><DateTimePicker label="Ends at" value={form.endsAt} onChange={value=>setForm({...form,endsAt:value})}/></div><Field label="Campaign status"><StyledSelect value={form.status} onChange={value=>setForm({...form,status:value as PromotionStatus})} options={STATUSES.filter(status=>status!=="ENDED").map(status=>({value:status,label:status.charAt(0)+status.slice(1).toLowerCase()}))}/></Field><p className="rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">A campaign is only eligible at checkout while its status is Active and the current time falls inside its schedule.</p></section>
            <section className="space-y-4 border-t border-border/60 pt-5">
              <div><h3 className="text-xs font-semibold">Storefront merchandising</h3><p className="mt-1 text-xs text-muted-foreground">These settings control storefront placement only; checkout priority remains unchanged.</p></div>
              <label className="flex items-center justify-between gap-4 rounded-lg bg-muted/40 p-3">
                <span><span className="block text-xs font-semibold">Feature this promotion</span><span className="mt-1 block text-[11px] text-muted-foreground">Place this campaign ahead of non-featured promotions in the storefront strip.</span></span>
                <input type="checkbox" checked={form.isFeatured} onChange={event=>setForm({...form,isFeatured:event.target.checked})} className="h-4 w-4 accent-[#0D62F1]"/>
              </label>
              <Field label="Storefront display priority" hint="Higher values appear first among promotions with the same featured status. Range: -1000 to 1000."><input type="number" min="-1000" max="1000" step="1" value={form.storefrontPriority} onChange={event=>setForm({...form,storefrontPriority:event.target.value})} className={inputClass}/></Field>
            </section>
            <section className="space-y-4 border-t border-border/60 pt-5"><h3 className="text-xs font-semibold">Usage controls</h3><div className="grid gap-4 sm:grid-cols-2"><Field label="Global usage limit"><input type="number" min="1" step="1" value={form.usageLimit} onChange={event=>setForm({...form,usageLimit:event.target.value})} className={inputClass} placeholder="Unlimited"/></Field><Field label="Per-customer limit"><input type="number" min="1" step="1" value={form.perCustomerLimit} onChange={event=>setForm({...form,perCustomerLimit:event.target.value})} className={inputClass} placeholder="Unlimited"/></Field></div><Field label="Priority" hint="Higher priority campaigns are considered first at checkout."><input type="number" min="-1000" max="1000" step="1" value={form.priority} onChange={event=>setForm({...form,priority:event.target.value})} className={inputClass}/></Field><label className="flex cursor-pointer items-start gap-3 rounded-lg bg-muted/30 p-3"><input type="checkbox" checked={form.isStackable} onChange={event=>setForm({...form,isStackable:event.target.checked})} className="mt-0.5 h-4 w-4 accent-[#0D62F1]"/><span><span className="block text-xs font-medium">Allow stacking</span><span className="mt-1 block text-[11px] leading-4 text-muted-foreground">Checkout may continue to consider lower-priority campaigns after applying this one.</span></span></label></section>
          </div>}
          {formStep === 4 && <div className="mx-auto max-w-2xl space-y-5">
            <div><h3 className="text-sm font-semibold">Review campaign</h3><p className="mt-1 text-xs text-muted-foreground">Check the details below before saving. You can go back to change any section.</p></div>
            <div className="rounded-xl border border-border/60 p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Offer</p><h4 className="mt-2 text-base font-semibold">{form.name || "Untitled campaign"}</h4><p className="mt-1 text-xs text-muted-foreground">{form.description || "No description"}</p><div className="mt-4 flex flex-wrap gap-2"><span className="rounded-full bg-muted px-3 py-1.5 text-xs">{form.applicationMethod==="AUTOMATIC"?"Automatic":"Code: "+(form.code||"Not set")}</span><span className="rounded-full bg-[#0D62F1]/10 px-3 py-1.5 text-xs text-[#4D91FF]">{form.discountType==="FREE_DELIVERY"?"Free delivery":form.discountType==="PERCENTAGE"?form.discountValue+"% off":money(form.discountValue)+" off"}</span></div></div>
            <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-muted/40 p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Audience</p><p className="mt-2 text-sm font-medium">{form.productIds.length+form.categoryIds.length===0?"All eligible products":`${form.productIds.length} products · ${form.categoryIds.length} categories`}</p><p className="mt-1 text-xs text-muted-foreground">Minimum spend: {money(form.minimumSubtotal)} · Quantity: {form.minimumQuantity||"No minimum"}</p></div><div className="rounded-xl bg-muted/40 p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Schedule</p><p className="mt-2 text-sm font-medium">{new Date(form.startsAt).toLocaleString("en-NG")}</p><p className="mt-1 text-xs text-muted-foreground">Until {new Date(form.endsAt).toLocaleString("en-NG")}</p><p className="mt-2 text-xs text-muted-foreground">Status: {form.status}</p></div></div>
            <div className="rounded-xl bg-muted/40 p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Checkout controls</p><p className="mt-2 text-xs">Global limit: {form.usageLimit||"Unlimited"} · Per customer: {form.perCustomerLimit||"Unlimited"} · Priority: {form.priority}</p><p className="mt-1 text-xs text-muted-foreground">Stacking: {form.isStackable?"Allowed":"Not allowed"}</p></div>
          </div>}
        </div>
        <div className="shrink-0 border-t border-border/70 bg-card p-4 sm:px-6">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={()=>setFormOpen(false)} className="h-10 rounded-lg px-4 text-xs font-medium hover:bg-muted">Cancel</button>
            <div className="flex gap-2">
              {formStep > 1 && <button type="button" onClick={()=>setFormStep(step=>step-1)} className="h-10 rounded-lg border border-border px-4 text-xs font-medium hover:bg-muted">Back</button>}
              {formStep < 4 ? <button type="button" onClick={()=>{
                if(formStep===1){
                  if(form.name.trim().length<2){setFormError("Enter a campaign name with at least 2 characters.");return;}
                  if(form.applicationMethod==="CODE"&&!/^[A-Z0-9_-]{3,40}$/.test(form.code.trim().toUpperCase())){setFormError("Enter a valid promotion code (3–40 letters, numbers, underscores or hyphens).");return;}
                  if(form.discountType!=="FREE_DELIVERY"&&(!(Number(form.discountValue)>0)||(form.discountType==="PERCENTAGE"&&Number(form.discountValue)>100))){setFormError("Enter a valid discount value.");return;}
                }
                if(formStep===3){
                  if(!form.startsAt||!form.endsAt||new Date(form.endsAt)<=new Date(form.startsAt)){setFormError("The campaign end date and time must be after the start date and time.");return;}
                }
                setFormError("");setFormStep(step=>step+1);
              }} className="h-10 rounded-lg bg-[#0D62F1] px-5 text-xs font-semibold text-white hover:bg-[#0b55d2]">Continue</button> : <button type="submit" disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0D62F1] px-5 text-xs font-semibold text-white hover:bg-[#0b55d2] disabled:opacity-60">{saving&&<Loader2 size={14} className="animate-spin" />}{editing?"Save changes":"Create campaign"}</button>}
            </div>
          </div>
        </div>
      </form>
    </SheetContent></Sheet>}
  </main>;
}
