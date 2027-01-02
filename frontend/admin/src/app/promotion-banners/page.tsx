"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ImagePlus, Loader2, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";

type BannerPosition = "HERO" | "TOP" | "BOTTOM";
type BannerStatus = "DRAFT" | "PUBLISHED" | "PAUSED";
type PromotionBanner = {
  id: string;
  title: string;
  position: BannerPosition;
  startAt: string;
  endAt: string;
  targetUrl: string | null;
  altText: string | null;
  eyebrow: string | null;
  headline: string | null;
  description: string | null;
  badgeText: string | null;
  primaryCtaLabel: string | null;
  primaryCtaUrl: string | null;
  secondaryCtaLabel: string | null;
  secondaryCtaUrl: string | null;
  priority: number;
  status: BannerStatus;
  imageUrl: string;
  mobileImageUrl: string | null;
  createdAt: string;
};

type BannerForm = {
  title: string;
  position: BannerPosition;
  startAt: string;
  endAt: string;
  targetUrl: string;
  altText: string;
  eyebrow: string;
  headline: string;
  description: string;
  badgeText: string;
  primaryCtaLabel: string;
  primaryCtaUrl: string;
  secondaryCtaLabel: string;
  secondaryCtaUrl: string;
  priority: string;
  status: BannerStatus;
};

const positions: BannerPosition[] = ["HERO", "TOP", "BOTTOM"];
const statuses: BannerStatus[] = ["DRAFT", "PUBLISHED", "PAUSED"];
const inputClass = "h-10 w-full min-w-0 rounded-lg border border-border/70 bg-muted/55 px-3 text-sm text-foreground placeholder:text-muted-foreground/80 outline-none transition focus:border-[#0D62F1] focus:bg-muted/70 focus:ring-2 focus:ring-[#0D62F1]/20";

function localDate(daysFromNow = 0) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function emptyForm(): BannerForm {
  return {
    title: "", position: "HERO", startAt: localDate(), endAt: localDate(7),
    targetUrl: "", altText: "", eyebrow: "", headline: "", description: "",
    badgeText: "", primaryCtaLabel: "", primaryCtaUrl: "",
    secondaryCtaLabel: "", secondaryCtaUrl: "", priority: "0", status: "DRAFT",
  };
}

function toForm(banner: PromotionBanner): BannerForm {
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block min-w-0 space-y-1.5"><span className="block text-xs font-medium">{label}</span>{children}</label>;
}

function dateTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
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
  const [form, setForm] = useState<BannerForm>(emptyForm);
  const [desktopImage, setDesktopImage] = useState<File | null>(null);
  const [mobileImage, setMobileImage] = useState<File | null>(null);

  const api = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await request(path, init);
    const payload = await response.json().catch(() => ({})) as { message?: string; error?: string };
    if (!response.ok) throw new Error(payload.message || payload.error || `Request failed (${response.status})`);
    return payload as T;
  }, [request]);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ banners: PromotionBanner[] }>("/api/v1/promotions/banners?page=1&limit=100");
      setBanners(result.banners);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load banners.");
    } finally {
      setBusy(false);
    }
  }, [api]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => banners.filter((banner) => {
    const term = search.trim().toLowerCase();
    return (positionFilter === "ALL" || banner.position === positionFilter) &&
      (statusFilter === "ALL" || banner.status === statusFilter) &&
      (!term || banner.title.toLowerCase().includes(term) || (banner.headline ?? "").toLowerCase().includes(term));
  }), [banners, positionFilter, statusFilter, search]);

  function create() {
    setEditing(null);
    setForm(emptyForm());
    setDesktopImage(null);
    setMobileImage(null);
    setError("");
    setNotice("");
    setOpen(true);
  }

  async function edit(item: PromotionBanner) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ banner: PromotionBanner }>(`/api/v1/promotions/banners/${item.id}`);
      setEditing(result.banner);
      setForm(toForm(result.banner));
      setDesktopImage(null);
      setMobileImage(null);
      setOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this banner.");
    } finally {
      setBusy(false);
    }
  }

  function update<K extends keyof BannerForm>(key: K, value: BannerForm[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (form.title.trim().length < 2) { setError("Enter a banner title with at least 2 characters."); return; }
    if (!form.startAt || !form.endAt || new Date(form.endAt) <= new Date(form.startAt)) { setError("The end date and time must be after the start date and time."); return; }
    if (!editing && !desktopImage) { setError("Choose a desktop banner image."); return; }
    if (Boolean(form.primaryCtaLabel.trim()) !== Boolean(form.primaryCtaUrl.trim())) { setError("Provide both the primary CTA label and URL, or leave both empty."); return; }
    if (Boolean(form.secondaryCtaLabel.trim()) !== Boolean(form.secondaryCtaUrl.trim())) { setError("Provide both the secondary CTA label and URL, or leave both empty."); return; }

    const body = new FormData();
    const fields: Record<string, string> = {
      title: form.title.trim(), position: form.position,
      startAt: new Date(form.startAt).toISOString(), endAt: new Date(form.endAt).toISOString(),
      targetUrl: form.targetUrl.trim(), altText: form.altText.trim(),
      eyebrow: form.eyebrow.trim(), headline: form.headline.trim(), description: form.description.trim(),
      badgeText: form.badgeText.trim(), primaryCtaLabel: form.primaryCtaLabel.trim(),
      primaryCtaUrl: form.primaryCtaUrl.trim(), secondaryCtaLabel: form.secondaryCtaLabel.trim(),
      secondaryCtaUrl: form.secondaryCtaUrl.trim(), priority: form.priority || "0", status: form.status,
    };
    Object.entries(fields).forEach(([key, value]) => body.append(key, value));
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
      setOpen(false);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this banner.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: PromotionBanner) {
    if (!window.confirm(`Delete “${item.title}”? Its uploaded images will be queued for cleanup.`)) return;
    setError("");
    setNotice("");
    try {
      await api(`/api/v1/promotions/banners/${item.id}`, { method: "DELETE" });
      setNotice(`“${item.title}” was deleted.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete this banner.");
    }
  }

  return <main className="w-full space-y-6 pb-10">
    <header className="flex flex-wrap items-end justify-between gap-4 pt-4">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><ImagePlus size={14}/> Marketing <span>/</span><span className="text-foreground">Storefront banners</span></div>
        <h1 className="text-2xl font-semibold tracking-tight">Storefront banners</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Manage hero, top and bottom banner placements, images and publishing schedules.</p>
      </div>
      <div className="flex items-center gap-2">
        <button onClick={() => void load()} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg bg-card px-3 text-xs font-medium hover:bg-accent disabled:opacity-50"><RefreshCw size={14} className={busy ? "animate-spin" : ""}/>Refresh</button>
        <button onClick={create} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D62F1] px-4 text-xs font-semibold text-white hover:bg-[#0b55d2]"><Plus size={15}/>New banner</button>
      </div>
    </header>

    {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-xs text-destructive"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error"><X size={14}/></button></div>}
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
        <label className="relative min-w-[180px] flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search banners..." className={inputClass + " pl-9"}/></label>
        <select value={positionFilter} onChange={event => setPositionFilter(event.target.value)} className={inputClass + " w-auto min-w-32"}><option value="ALL">All placements</option>{positions.map(value => <option key={value} value={value}>{value}</option>)}</select>
        <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className={inputClass + " w-auto min-w-32"}><option value="ALL">All statuses</option>{statuses.map(value => <option key={value} value={value}>{value}</option>)}</select>
      </div>
      {busy && banners.length === 0 ? <div className="p-10 text-center text-xs text-muted-foreground"><Loader2 size={18} className="mx-auto mb-2 animate-spin"/>Loading banners...</div> : filtered.length === 0 ? <div className="p-10 text-center text-xs text-muted-foreground">No banners match these filters.</div> : <div className="divide-y divide-border/70">
        {filtered.map(item => <article key={item.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
          <img src={item.imageUrl} alt={item.altText || item.title} className="h-24 w-full rounded-lg object-cover sm:w-40"/>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{item.title}</h3><span className="rounded-full bg-muted px-2 py-1 text-[10px]">{item.position}</span><span className="rounded-full bg-muted px-2 py-1 text-[10px]">{item.status}</span></div><p className="mt-1 truncate text-xs text-muted-foreground">{item.headline || item.description || "No headline or description"}</p><p className="mt-2 text-[10px] text-muted-foreground">Priority {item.priority} · {dateTime(item.startAt)} – {dateTime(item.endAt)}</p></div>
          <div className="flex shrink-0 gap-2"><button onClick={() => void edit(item)} className="h-9 rounded-lg border border-border px-3 text-xs font-medium hover:bg-muted">Edit</button><button onClick={() => void remove(item)} aria-label={`Delete ${item.title}`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-destructive hover:bg-destructive/5"><Trash2 size={14}/></button></div>
        </article>)}
      </div>}
    </section>

    {open && <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
      <button aria-label="Close banner editor" onClick={() => setOpen(false)} className="absolute inset-0 cursor-default"/>
      <form onSubmit={save} className="relative flex h-full w-full max-w-3xl flex-col bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-4 sm:px-6"><div><h2 className="text-base font-semibold">{editing ? "Edit banner" : "Create banner"}</h2><p className="mt-1 text-xs text-muted-foreground">Configure the content and placement without changing storefront layout.</p></div><button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-2 hover:bg-muted"><X size={17}/></button></div>
        <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
          {error && <div role="alert" className="rounded-lg bg-destructive/5 px-3 py-2 text-xs text-destructive">{error}</div>}
          <section className="space-y-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Placement and schedule</h3><div className="grid gap-4 sm:grid-cols-2">
            <Field label="Banner title"><input required minLength={2} maxLength={120} value={form.title} onChange={event => update("title", event.target.value)} className={inputClass} placeholder="Campaign banner name"/></Field>
            <Field label="Placement"><select value={form.position} onChange={event => update("position", event.target.value as BannerPosition)} className={inputClass}>{positions.map(value => <option key={value} value={value}>{value}</option>)}</select></Field>
            <Field label="Starts at"><input required type="datetime-local" value={form.startAt} onChange={event => update("startAt", event.target.value)} className={inputClass}/></Field>
            <Field label="Ends at"><input required type="datetime-local" value={form.endAt} onChange={event => update("endAt", event.target.value)} className={inputClass}/></Field>
            <Field label="Status"><select value={form.status} onChange={event => update("status", event.target.value as BannerStatus)} className={inputClass}>{statuses.map(value => <option key={value} value={value}>{value}</option>)}</select></Field>
            <Field label="Priority"><input type="number" min={-1000} max={1000} value={form.priority} onChange={event => update("priority", event.target.value)} className={inputClass}/></Field>
          </div></section>
          <section className="space-y-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Banner images</h3><div className="grid gap-4 sm:grid-cols-2">
            <Field label={editing ? "Replace desktop image (optional)" : "Desktop image (required)"}><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" required={!editing} onChange={event => setDesktopImage(event.target.files?.[0] ?? null)} className="block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-2 file:text-xs"/></Field>
            <Field label="Mobile image (optional)"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => setMobileImage(event.target.files?.[0] ?? null)} className="block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-2 file:text-xs"/></Field>
            {editing && <div className="sm:col-span-2"><p className="mb-2 text-[11px] text-muted-foreground">Current desktop image</p><img src={editing.imageUrl} alt={editing.altText || editing.title} className="h-28 w-full rounded-lg object-cover sm:w-56"/>{editing.mobileImageUrl && <p className="mt-2 text-[11px] text-muted-foreground">A mobile image is currently configured.</p>}</div>}
            <Field label="Image alt text"><input maxLength={255} value={form.altText} onChange={event => update("altText", event.target.value)} className={inputClass}/></Field>
          </div></section>
          <section className="space-y-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Content</h3><div className="grid gap-4 sm:grid-cols-2">
            <Field label="Eyebrow"><input maxLength={80} value={form.eyebrow} onChange={event => update("eyebrow", event.target.value)} className={inputClass}/></Field>
            <Field label="Badge text"><input maxLength={40} value={form.badgeText} onChange={event => update("badgeText", event.target.value)} className={inputClass}/></Field>
            <div className="sm:col-span-2"><Field label="Headline"><input maxLength={160} value={form.headline} onChange={event => update("headline", event.target.value)} className={inputClass}/></Field></div>
            <div className="sm:col-span-2"><Field label="Description"><textarea maxLength={500} rows={3} value={form.description} onChange={event => update("description", event.target.value)} className={inputClass + " h-auto py-2"}/></Field></div>
          </div></section>
          <section className="space-y-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Links and calls to action</h3><div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Banner target URL"><input value={form.targetUrl} onChange={event => update("targetUrl", event.target.value)} className={inputClass} placeholder="/category/... or https://..."/></Field></div>
            <Field label="Primary CTA label"><input maxLength={60} value={form.primaryCtaLabel} onChange={event => update("primaryCtaLabel", event.target.value)} className={inputClass}/></Field>
            <Field label="Primary CTA URL"><input value={form.primaryCtaUrl} onChange={event => update("primaryCtaUrl", event.target.value)} className={inputClass}/></Field>
            <Field label="Secondary CTA label"><input maxLength={60} value={form.secondaryCtaLabel} onChange={event => update("secondaryCtaLabel", event.target.value)} className={inputClass}/></Field>
            <Field label="Secondary CTA URL"><input value={form.secondaryCtaUrl} onChange={event => update("secondaryCtaUrl", event.target.value)} className={inputClass}/></Field>
          </div></section>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border/70 bg-card p-4 sm:px-6"><button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg px-4 text-xs font-medium hover:bg-muted">Cancel</button><button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D62F1] px-5 text-xs font-semibold text-white hover:bg-[#0b55d2] disabled:opacity-60">{saving && <Loader2 size={14} className="animate-spin"/>}{editing ? "Save changes" : "Create banner"}</button></div>
      </form>
    </div>}
  </main>;
}
