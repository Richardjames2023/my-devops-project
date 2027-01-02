"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { CalendarDays, Clock, ImagePlus, Loader2, Plus, RefreshCw, Search, Trash2, X, Eye } from "lucide-react";
import { format } from "date-fns";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useStaffSession } from "@/lib/staff-session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from "@/components/ui/form";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";

type BannerPosition = "HERO" | "TOP" | "BOTTOM";
type BannerStatus = "DRAFT" | "PUBLISHED" | "PAUSED";
type PromotionBanner = {
  id: string; title: string; position: BannerPosition; startAt: string; endAt: string;
  targetUrl: string | null; altText: string | null; eyebrow: string | null;
  headline: string | null; description: string | null; badgeText: string | null;
  primaryCtaLabel: string | null; primaryCtaUrl: string | null;
  secondaryCtaLabel: string | null; secondaryCtaUrl: string | null;
  priority: number; status: BannerStatus; imageUrl: string;
  mobileImageUrl: string | null; createdAt: string;
};

const bannerSchema = z.object({
  title: z.string().trim().min(2, "Enter a banner title with at least 2 characters.").max(120),
  position: z.enum(["HERO", "TOP", "BOTTOM"]),
  startAt: z.string().min(1, "Choose a start date and time."),
  endAt: z.string().min(1, "Choose an end date and time."),
  targetUrl: z.string().trim(),
  altText: z.string().trim().max(255),
  eyebrow: z.string().trim().max(80),
  headline: z.string().trim().max(160),
  description: z.string().trim().max(500),
  badgeText: z.string().trim().max(40),
  primaryCtaLabel: z.string().trim().max(60),
  primaryCtaUrl: z.string().trim(),
  secondaryCtaLabel: z.string().trim().max(60),
  secondaryCtaUrl: z.string().trim(),
  priority: z.string().refine(value => /^-?\d+$/.test(value) && Number(value) >= -1000 && Number(value) <= 1000, "Priority must be between -1000 and 1000."),
  status: z.enum(["DRAFT", "PUBLISHED", "PAUSED"]),
}).superRefine((value, context) => {
  if (value.startAt && value.endAt && new Date(value.endAt) <= new Date(value.startAt)) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "The end date and time must be after the start date and time." });
  }
  if (Boolean(value.primaryCtaLabel) !== Boolean(value.primaryCtaUrl)) {
    context.addIssue({ code: "custom", path: ["primaryCtaUrl"], message: "Provide both the primary CTA label and URL, or leave both empty." });
  }
  if (Boolean(value.secondaryCtaLabel) !== Boolean(value.secondaryCtaUrl)) {
    context.addIssue({ code: "custom", path: ["secondaryCtaUrl"], message: "Provide both the secondary CTA label and URL, or leave both empty." });
  }
});
type BannerFormValues = z.infer<typeof bannerSchema>;

const positions: BannerPosition[] = ["HERO", "TOP", "BOTTOM"];
const statuses: BannerStatus[] = ["DRAFT", "PUBLISHED", "PAUSED"];
function localDate(daysFromNow = 0) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}
function emptyForm(): BannerFormValues {
  return {
    title: "", position: "HERO", startAt: localDate(), endAt: localDate(7),
    targetUrl: "", altText: "", eyebrow: "", headline: "", description: "",
    badgeText: "", primaryCtaLabel: "", primaryCtaUrl: "",
    secondaryCtaLabel: "", secondaryCtaUrl: "", priority: "0", status: "DRAFT",
  };
}
function toForm(banner: PromotionBanner): BannerFormValues {
  const local = (value: string) => {
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  return {
    title: banner.title, position: banner.position, startAt: local(banner.startAt), endAt: local(banner.endAt),
    targetUrl: banner.targetUrl ?? "", altText: banner.altText ?? "", eyebrow: banner.eyebrow ?? "",
    headline: banner.headline ?? "", description: banner.description ?? "", badgeText: banner.badgeText ?? "",
    primaryCtaLabel: banner.primaryCtaLabel ?? "", primaryCtaUrl: banner.primaryCtaUrl ?? "",
    secondaryCtaLabel: banner.secondaryCtaLabel ?? "", secondaryCtaUrl: banner.secondaryCtaUrl ?? "",
    priority: String(banner.priority), status: banner.status,
  };
}
function dateTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function DateTimePicker({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const parsed = value ? new Date(value) : new Date();
  const validDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const timeValue = value ? value.slice(11, 16) : "09:00";
  function commit(date: Date, time: string) {
    const [hours, minutes] = time.split(":").map(Number);
    date.setHours(hours || 0, minutes || 0, 0, 0);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    onChange(local.toISOString().slice(0, 16));
  }
  return <div className="space-y-1.5"><span className="block text-xs font-medium">{label}</span><div className="flex min-w-0 gap-2">
    <Popover><PopoverTrigger asChild><button type="button" className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg bg-muted/45 px-3 text-left text-xs hover:bg-muted focus:outline-none focus:ring-2 focus:ring-[#0D62F1]/20"><CalendarDays size={13} className="shrink-0 text-muted-foreground"/><span className="truncate">{format(validDate, "dd MMM yyyy")}</span></button></PopoverTrigger><PopoverContent align="start" className="w-auto rounded-xl border-0 p-2 shadow-xl"><Calendar mode="single" selected={validDate} onSelect={date => date && commit(date, timeValue)} initialFocus/></PopoverContent></Popover>
    <label className="flex h-9 w-24 shrink-0 items-center gap-2 rounded-lg bg-muted/45 px-2.5 focus-within:ring-2 focus-within:ring-[#0D62F1]/20"><Clock size={13} className="shrink-0 text-muted-foreground"/><input aria-label={label + " time"} type="time" value={timeValue} onChange={event => commit(new Date(validDate), event.target.value)} className="min-w-0 w-full bg-transparent text-xs outline-none"/></label>
  </div></div>;
}
function ImagePreview({ src, alt }: { src: string; alt: string }) {
  return <Popover><PopoverTrigger asChild><button type="button" aria-label="Preview banner image" title="Preview image" className="inline-flex size-8 items-center justify-center rounded-lg text-[#0D62F1] transition-colors hover:bg-[#0D62F1]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/25"><Eye size={16}/></button></PopoverTrigger><PopoverContent align="start" className="w-72 rounded-xl border-0 p-2 shadow-xl"><img src={src} alt={alt} className="max-h-48 w-full rounded-lg object-contain"/><p className="mt-2 truncate text-[11px] text-muted-foreground">{alt}</p></PopoverContent></Popover>;
}

export default function PromotionBannersPage() {
  const { request } = useStaffSession();
  const [banners, setBanners] = useState<PromotionBanner[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [positionFilter, setPositionFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PromotionBanner | null>(null);
  const [desktopImage, setDesktopImage] = useState<File | null>(null);
  const [mobileImage, setMobileImage] = useState<File | null>(null);
  const [targetUrlManuallyEdited, setTargetUrlManuallyEdited] = useState(false);
  const form = useForm<BannerFormValues>({
    resolver: zodResolver(bannerSchema), defaultValues: emptyForm(),
    mode: "onSubmit", reValidateMode: "onChange",
  });

  const api = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await request(path, init);
    const payload = await response.json().catch(() => ({})) as { message?: string; error?: string; errors?: Record<string, string[]> };
    if (!response.ok) {
      const details = payload.errors ? Object.entries(payload.errors).flatMap(([field, messages]) => messages.map(message => `${field}: ${message}`)).join(" · ") : "";
      throw new Error(details || payload.message || payload.error || `Request failed (${response.status})`);
    }
    return payload as T;
  }, [request]);

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const result = await api<{ banners: PromotionBanner[] }>("/api/v1/promotions/banners?page=1&limit=100");
      setBanners(result.banners);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load banners.");
    } finally { setBusy(false); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => banners.filter(banner => {
    const term = search.trim().toLowerCase();
    return (positionFilter === "ALL" || banner.position === positionFilter) &&
      (statusFilter === "ALL" || banner.status === statusFilter) &&
      (!term || banner.title.toLowerCase().includes(term) || (banner.headline ?? "").toLowerCase().includes(term));
  }), [banners, positionFilter, statusFilter, search]);

  function create() {
    setEditing(null); form.reset(emptyForm()); setDesktopImage(null); setMobileImage(null); setTargetUrlManuallyEdited(false);
    setError(""); setNotice(""); setOpen(true);
  }
  async function edit(item: PromotionBanner) {
    setBusy(true); setError("");
    try {
      const result = await api<{ banner: PromotionBanner }>(`/api/v1/promotions/banners/${item.id}`);
      setEditing(result.banner); form.reset(toForm(result.banner));
      setDesktopImage(null); setMobileImage(null); setOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this banner.");
    } finally { setBusy(false); }
  }

  async function save(values: BannerFormValues) {
    setError(""); setNotice("");
    if (!editing && !desktopImage) {
      setError("Choose a desktop banner image.");
      return;
    }
    const body = new FormData();
    const fields: Record<string, string> = {
      title: values.title.trim(), position: values.position,
      startAt: new Date(values.startAt).toISOString(), endAt: new Date(values.endAt).toISOString(),
      altText: values.altText.trim(),
      eyebrow: values.eyebrow.trim(), headline: values.headline.trim(), description: values.description.trim(),
      badgeText: values.badgeText.trim(), primaryCtaLabel: values.primaryCtaLabel.trim(),
      primaryCtaUrl: values.primaryCtaUrl.trim(), secondaryCtaLabel: values.secondaryCtaLabel.trim(),
      secondaryCtaUrl: values.secondaryCtaUrl.trim(), priority: values.priority || "0", status: values.status,
    };
    Object.entries(fields).forEach(([key, value]) => body.append(key, value));
    if (values.targetUrl.trim()) body.append("targetUrl", values.targetUrl.trim());
    if (desktopImage) body.append("image", desktopImage);
    if (mobileImage) body.append("mobileImage", mobileImage);
    setSaving(true);
    try {
      if (editing) {
        await api(`/api/v1/promotions/banners/${editing.id}`, { method: "PATCH", body });
        setNotice("Banner updated successfully.");
      } else {
        await api("/api/v1/promotions/banners", { method: "POST", body });
        setNotice("Banner created successfully.");
      }
      setOpen(false); await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this banner.");
    } finally { setSaving(false); }
  }

  async function remove(item: PromotionBanner) {
    if (!window.confirm(`Delete “${item.title}”? Its uploaded images will be queued for cleanup.`)) return;
    setError(""); setNotice("");
    try {
      await api(`/api/v1/promotions/banners/${item.id}`, { method: "DELETE" });
      setNotice(`“${item.title}” was deleted.`); await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete this banner.");
    }
  }

  const fieldClass = "grid gap-1.5";
  const selectOptions = (values: string[]) => values.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>);

  return <main className="w-full space-y-6 pb-10">
    <header className="flex flex-wrap items-end justify-between gap-4 pt-4">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><ImagePlus size={14}/> Marketing <span>/</span><span className="text-foreground">Storefront banners</span></div>
        <h1 className="text-2xl font-semibold tracking-tight">Storefront banners</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Manage hero, top and bottom banner placements, images and publishing schedules.</p>
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" onClick={() => void load()} disabled={busy}><RefreshCw size={14} className={busy ? "animate-spin" : ""}/>Refresh</Button>
        <Button type="button" onClick={create}><Plus size={15}/>New banner</Button>
      </div>
    </header>

    {error && <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-xs text-destructive">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-600">{notice}</div>}

    <section className="grid gap-3 sm:grid-cols-3">
      {positions.map(position => <div key={position} className="rounded-xl bg-card p-4 shadow-sm"><p className="text-xs text-muted-foreground">{position} placement</p><p className="mt-2 text-2xl font-semibold">{banners.filter(item => item.position === position).length}</p><p className="mt-1 text-[11px] text-muted-foreground">Configured banners</p></div>)}
    </section>

    <section className="rounded-xl bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div><h2 className="text-sm font-semibold">Banner library</h2><p className="mt-1 text-xs text-muted-foreground">Published banners are displayed only while their schedule is active.</p></div>
        <span className="text-[10px] text-muted-foreground">{filtered.length} results</span>
      </div>
      <div className="flex flex-wrap gap-2 border-y border-border/70 p-4">
        <div className="relative min-w-[180px] flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search banners..." className="pl-9"/></div>
        <Select value={positionFilter} onValueChange={setPositionFilter}>
          <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="All placements"/></SelectTrigger>
          <SelectContent><SelectItem value="ALL">All placements</SelectItem>{selectOptions(positions)}</SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="All statuses"/></SelectTrigger>
          <SelectContent><SelectItem value="ALL">All statuses</SelectItem>{selectOptions(statuses)}</SelectContent>
        </Select>
      </div>
      {busy && banners.length === 0 ? <div className="p-10 text-center text-xs text-muted-foreground"><Loader2 size={18} className="mx-auto mb-2 animate-spin"/>Loading banners...</div> : filtered.length === 0 ? <div className="p-10 text-center text-xs text-muted-foreground">No banners match these filters.</div> : <div className="divide-y divide-border/70">
        {filtered.map(item => <article key={item.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
          <img src={item.imageUrl} alt={item.altText || item.title} className="h-24 w-full rounded-lg object-cover sm:w-40"/>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{item.title}</h3><span className="rounded-full bg-muted px-2 py-1 text-[10px]">{item.position}</span><span className="rounded-full bg-muted px-2 py-1 text-[10px]">{item.status}</span></div><p className="mt-1 truncate text-xs text-muted-foreground">{item.headline || item.description || "No headline or description"}</p><p className="mt-2 text-[10px] text-muted-foreground">Priority {item.priority} · {dateTime(item.startAt)} – {dateTime(item.endAt)}</p></div>
          <div className="flex shrink-0 gap-2"><Button type="button" variant="outline" size="sm" onClick={() => void edit(item)}>Edit</Button><Button type="button" variant="outline" size="icon" onClick={() => void remove(item)} aria-label={`Delete ${item.title}`} className="text-destructive"><Trash2 size={14}/></Button></div>
        </article>)}
      </div>}
    </section>

    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="right-3 top-3 bottom-3 h-auto w-[min(calc(100vw-1.5rem),44rem)] max-w-none gap-0 overflow-hidden rounded-xl border-0 bg-card p-0 shadow-2xl sm:right-4 sm:top-4 sm:bottom-4 sm:w-[min(calc(100vw-2rem),44rem)] sm:max-w-[44rem]">
        <SheetHeader className="border-b border-border/70 px-5 py-4 sm:px-6">
          <SheetTitle>{editing ? "Edit banner" : "Create banner"}</SheetTitle>
          <SheetDescription>Configure the content and placement without changing storefront layout.</SheetDescription>
        </SheetHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(save)} className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-card">
            <div className="mx-auto w-full min-w-0 max-w-[720px] flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4 sm:px-6">
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Placement and schedule</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField control={form.control} name="title" render={({field}) => <FormItem className={fieldClass}><FormLabel>Banner title</FormLabel><FormControl><Input {...field} placeholder="Campaign banner name" maxLength={120} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="position" render={({field}) => <FormItem className={fieldClass}><FormLabel>Placement</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl><SelectContent>{selectOptions(positions)}</SelectContent></Select><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="startAt" render={({field}) => <FormItem className={fieldClass}><FormControl><DateTimePicker label="Starts at" value={field.value} onChange={field.onChange}/></FormControl><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="endAt" render={({field}) => <FormItem className={fieldClass}><FormControl><DateTimePicker label="Ends at" value={field.value} onChange={field.onChange}/></FormControl><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="status" render={({field}) => <FormItem className={fieldClass}><FormLabel>Status</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl><SelectContent>{selectOptions(statuses)}</SelectContent></Select><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="priority" render={({field}) => <FormItem className={fieldClass}><FormLabel>Priority</FormLabel><FormControl><Input type="number" min={-1000} max={1000} {...field}/></FormControl><FormMessage/></FormItem>}/>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Banner images</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className={fieldClass}><label className="text-xs font-medium">{editing ? "Replace desktop image (optional)" : "Desktop image (required)"}</label><div className="flex min-w-0 items-center gap-2"><Input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => setDesktopImage(event.target.files?.[0] ?? null)} className="h-9 min-w-0 flex-1 rounded-lg border-0 bg-muted/50 px-2 text-[11px] shadow-none file:mr-2 file:border-0 file:bg-transparent file:text-[11px]"/>{desktopImage && <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Remove selected desktop image" onClick={() => setDesktopImage(null)}><X size={14}/></Button>}</div>{desktopImage && <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground">{desktopImage.name}</span><ImagePreview src={URL.createObjectURL(desktopImage)} alt={desktopImage.name}/></div>}{!desktopImage && editing && <ImagePreview src={editing.imageUrl} alt={editing.altText || editing.title}/>}</div>
                  <div className={fieldClass}><label className="text-xs font-medium">Mobile image (optional)</label><div className="flex min-w-0 items-center gap-2"><Input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => setMobileImage(event.target.files?.[0] ?? null)} className="h-9 min-w-0 flex-1 rounded-lg border-0 bg-muted/50 px-2 text-[11px] shadow-none file:mr-2 file:border-0 file:bg-transparent file:text-[11px]"/>{mobileImage && <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Remove selected mobile image" onClick={() => setMobileImage(null)}><X size={14}/></Button>}</div>{mobileImage && <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground">{mobileImage.name}</span><ImagePreview src={URL.createObjectURL(mobileImage)} alt={mobileImage.name}/></div>}{!mobileImage && editing?.mobileImageUrl && <ImagePreview src={editing.mobileImageUrl} alt="Current mobile banner image"/>}</div>
                  <FormField control={form.control} name="altText" render={({field}) => <FormItem className={fieldClass}><FormLabel>Image alt text</FormLabel><FormControl><Input {...field} maxLength={255} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Content</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField control={form.control} name="eyebrow" render={({field}) => <FormItem className={fieldClass}><FormLabel>Eyebrow</FormLabel><FormControl><Input {...field} maxLength={80} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="badgeText" render={({field}) => <FormItem className={fieldClass}><FormLabel>Badge text</FormLabel><FormControl><Input {...field} maxLength={40} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                  <div className="sm:col-span-2"><FormField control={form.control} name="headline" render={({field}) => <FormItem className={fieldClass}><FormLabel>Headline</FormLabel><FormControl><Input {...field} maxLength={160} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/></div>
                  <div className="sm:col-span-2"><FormField control={form.control} name="description" render={({field}) => <FormItem className={fieldClass}><FormLabel>Description</FormLabel><FormControl><Textarea {...field} maxLength={500} rows={2} className="min-h-16 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/></div>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Links and calls to action</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2"><FormField control={form.control} name="targetUrl" render={({field}) => <FormItem className={fieldClass}><FormLabel>Banner target URL</FormLabel><FormControl><Input {...field} onChange={event => { setTargetUrlManuallyEdited(true); field.onChange(event); }} placeholder="Automatically follows the primary CTA URL; edit to override" className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/></div>
                  <FormField control={form.control} name="primaryCtaLabel" render={({field}) => <FormItem className={fieldClass}><FormLabel>Primary CTA label</FormLabel><FormControl><Input {...field} maxLength={60} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="primaryCtaUrl" render={({field}) => <FormItem className={fieldClass}><FormLabel>Primary CTA URL</FormLabel><FormControl><Input {...field} onChange={event => { const value = event.target.value; field.onChange(value); if (!targetUrlManuallyEdited) form.setValue("targetUrl", value, { shouldDirty: true, shouldValidate: true }); }} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="secondaryCtaLabel" render={({field}) => <FormItem className={fieldClass}><FormLabel>Secondary CTA label</FormLabel><FormControl><Input {...field} maxLength={60} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                  <FormField control={form.control} name="secondaryCtaUrl" render={({field}) => <FormItem className={fieldClass}><FormLabel>Secondary CTA URL</FormLabel><FormControl><Input {...field} className="h-9 rounded-lg border-0 bg-muted/50 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl><FormMessage/></FormItem>}/>
                </div>
              </section>
            </div>
            <SheetFooter className="shrink-0 flex-row justify-end border-t border-border/70 bg-card px-5 py-4 sm:px-6">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving && <Loader2 size={14} className="animate-spin"/>}{editing ? "Save changes" : "Create banner"}</Button>
            </SheetFooter>
          </form>
        </Form>
      </SheetContent>
    </Sheet>
  </main>;
}
