"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle, ArrowDown, ArrowUp, Check, ChevronRight, FolderTree,
  Loader2, MoreHorizontal, Package, Pencil, Plus, RefreshCw, Search,
  Shapes, Tag, ToggleLeft, ToggleRight, X,
} from "lucide-react";
import { apiRequest } from "@/lib/promotions-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { products: number };
};

type CategoryForm = { name: string; slug: string; description: string };

const emptyForm: CategoryForm = { name: "", slug: "", description: "" };
const slugify = (value: string) => value.toLowerCase().trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function Metric({ label, value, icon: Icon }: { label: string; value: number; icon: typeof Tag }) {
  return <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-sm">
    <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-muted"><Icon size={15}/></span>{label}</div>
    <p className="mt-3 text-2xl font-bold tabular-nums">{value.toLocaleString("en-NG")}</p>
  </div>;
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<CategoryForm>(emptyForm);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadCategories = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ categories: Category[] }>("/api/v1/categories/admin");
      setCategories(result.categories);
      setSelectedId(current => current && result.categories.some(item => item.id === current) ? current : result.categories[0]?.id ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load categories.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void loadCategories(); }, [loadCategories]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return categories.filter(category => !term || [category.name, category.slug, category.description ?? ""].some(value => value.toLowerCase().includes(term)));
  }, [categories, search]);
  const selected = categories.find(category => category.id === selectedId) ?? null;
  const activeCount = categories.filter(category => category.isActive).length;
  const productCount = categories.reduce((total, category) => total + (category._count?.products ?? 0), 0);

  function startCreate() {
    setSelectedId(null);
    setForm(emptyForm);
    setEditing(false);
    setError("");
  }
  function startEdit(category: Category) {
    setSelectedId(category.id);
    setForm({ name: category.name, slug: category.slug, description: category.description ?? "" });
    setEditing(true);
    setError("");
  }
  function selectCategory(category: Category) {
    setSelectedId(category.id);
    setEditing(false);
    setError("");
  }
  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = { name: form.name.trim(), slug: slugify(form.slug || form.name), description: form.description.trim() || null };
      if (!payload.name || !payload.slug) throw new Error("Category name and slug are required.");
      const result = editing && selectedId
        ? await apiRequest<{ category: Category }>(`/api/v1/categories/${selectedId}`, { method: "PATCH", body: JSON.stringify(payload) })
        : await apiRequest<{ category: Category }>("/api/v1/categories", { method: "POST", body: JSON.stringify(payload) });
      setNotice(editing ? "Category updated." : "Category created.");
      setSelectedId(result.category.id);
      setEditing(false);
      await loadCategories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save category.");
    } finally {
      setSaving(false);
    }
  }
  async function toggleActive(category: Category) {
    setError("");
    try {
      await apiRequest(`/api/v1/categories/${category.id}/status`, { method: "PATCH", body: JSON.stringify({ isActive: !category.isActive }) });
      setNotice(category.isActive ? "Category hidden from the storefront." : "Category is active on the storefront.");
      await loadCategories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update category status.");
    }
  }

  return <div className="mx-auto w-full max-w-[1600px] space-y-6 pb-12 pt-5">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Shapes size={14}/> Catalogue <span className="opacity-50">/</span><span className="text-foreground">Categories</span></div>
        <h1 className="font-[family-name:var(--font-aftika-soft)] text-3xl font-bold tracking-tight">Categories</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">Organise the products in your catalogue and control which categories appear on your storefront.</p>
      </div>
      <Button onClick={startCreate} className="h-11 rounded-xl bg-[#0D62F1] px-5 hover:bg-blue-700"><Plus size={16} className="mr-2"/> New category</Button>
    </div>

    <section className="grid gap-3 sm:grid-cols-3">
      <Metric label="Total categories" value={categories.length} icon={FolderTree}/>
      <Metric label="Active categories" value={activeCount} icon={ToggleRight}/>
      <Metric label="Products categorised" value={productCount} icon={Package}/>
    </section>

    <section className="rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="text-sm font-semibold">Storefront navigation preview</h2><p className="mt-1 text-xs text-muted-foreground">Active categories available to customers</p></div>
        <span className="text-[11px] text-muted-foreground">{activeCount} visible</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {categories.filter(item => item.isActive).slice(0, 12).map(item => <button key={item.id} onClick={() => selectCategory(item)} className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${selectedId === item.id ? "border-[#0D62F1]/40 bg-[#0D62F1]/10 text-[#0D62F1]" : "border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted"}`}>{item.name}</button>)}
        {activeCount === 0 && <p className="text-xs text-muted-foreground">No active categories yet.</p>}
      </div>
    </section>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-sm text-rose-600"><AlertCircle size={16} className="mt-0.5 shrink-0"/><span>{error}</span><button onClick={() => setError("")} className="ml-auto" aria-label="Dismiss error"><X size={14}/></button></div>}
    {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-600"><Check size={16}/>{notice}<button onClick={() => setNotice("")} className="ml-auto" aria-label="Dismiss notice"><X size={14}/></button></div>}

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.85fr)]">
      <section className="min-w-0 rounded-2xl border border-border/60 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-base font-semibold">Category list</h2><p className="mt-1 text-xs text-muted-foreground">Select a category to view or edit its details.</p></div>
          <Button variant="outline" size="sm" onClick={() => void loadCategories()} disabled={busy} className="rounded-lg">{busy ? <Loader2 size={14} className="mr-2 animate-spin"/> : <RefreshCw size={14} className="mr-2"/>} Refresh</Button>
        </div>
        <div className="relative mt-4"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search category name or slug..." className="h-10 rounded-xl border-0 bg-muted/55 pl-9 text-sm focus-visible:ring-[#0D62F1]/25"/></div>
        <div className="mt-4 space-y-2">
          {busy ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 size={17} className="animate-spin"/> Loading categories...</div>
          : filtered.length === 0 ? <div className="rounded-xl border border-dashed border-border p-10 text-center"><FolderTree size={26} className="mx-auto text-muted-foreground"/><p className="mt-3 text-sm font-medium">{categories.length ? "No matching categories" : "No categories yet"}</p><p className="mt-1 text-xs text-muted-foreground">Create your first category to organise your products.</p><Button onClick={startCreate} size="sm" className="mt-4 rounded-lg bg-[#0D62F1]"><Plus size={14} className="mr-1"/> Create category</Button></div>
          : filtered.map(category => <div key={category.id} className={`group flex items-center gap-2 rounded-xl border p-3 transition-colors ${selectedId === category.id && !editing ? "border-[#0D62F1]/35 bg-[#0D62F1]/5" : "border-border/60 bg-background hover:bg-muted/30"}`}>
              <button onClick={() => selectCategory(category)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Tag size={16}/></span>
                <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-semibold">{category.name}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${category.isActive ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{category.isActive ? "Active" : "Hidden"}</span></span><span className="mt-1 block truncate text-[11px] text-muted-foreground">/{category.slug} · {category._count?.products ?? 0} products</span></span>
                <ChevronRight size={16} className="shrink-0 text-muted-foreground"/>
              </button>
              <Button variant="ghost" size="icon" onClick={() => startEdit(category)} aria-label={`Edit ${category.name}`} className="h-8 w-8 shrink-0 rounded-lg"><Pencil size={14}/></Button>
            </div>)}
        </div>
        <p className="mt-4 text-[11px] text-muted-foreground">Categories are sorted alphabetically by the current backend. Parent/child nesting and manual ordering are not yet supported by the category data model.</p>
      </section>

      <aside className="space-y-4">
        <section className="rounded-2xl border border-border/60 bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold">{editing ? (selectedId ? "Edit category" : "New category") : "New category"}</h2><p className="mt-1 text-xs text-muted-foreground">{editing ? "Update the category details." : "Add a category to your catalogue."}</p></div><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0D62F1]/10 text-[#0D62F1]"><Plus size={17}/></span></div>
          <form onSubmit={saveCategory} className="mt-4 space-y-4">
            <label className="block space-y-1.5 text-xs font-medium">Name<Input required value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value, ...(current.slug === slugify(current.name) || !current.slug ? { slug: slugify(event.target.value) } : {}) }))} placeholder="e.g. Home & living" className="h-10 rounded-lg bg-muted/45"/></label>
            <label className="block space-y-1.5 text-xs font-medium">URL slug<Input required value={form.slug} onChange={event => setForm(current => ({ ...current, slug: slugify(event.target.value) }))} placeholder="home-living" className="h-10 rounded-lg bg-muted/45"/></label>
            <label className="block space-y-1.5 text-xs font-medium">Description <span className="font-normal text-muted-foreground">· optional</span><Textarea value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} rows={3} placeholder="Briefly describe this category..." className="resize-y rounded-lg bg-muted/45"/></label>
            <div className="flex gap-2"><Button type="submit" disabled={saving || !form.name.trim() || !form.slug.trim()} className="h-10 flex-1 rounded-lg bg-[#0D62F1] hover:bg-blue-700">{saving ? <Loader2 size={15} className="mr-2 animate-spin"/> : <Check size={15} className="mr-2"/>}{editing ? "Save changes" : "Create category"}</Button>{editing && <Button type="button" variant="outline" onClick={startCreate} className="h-10 rounded-lg">Cancel</Button>}</div>
          </form>
        </section>

        {selected && !editing && <section className="rounded-2xl border border-border/60 bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Selected category</p><h3 className="mt-1 text-lg font-semibold">{selected.name}</h3><p className="mt-1 text-xs text-muted-foreground">/{selected.slug}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${selected.isActive ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{selected.isActive ? "Active" : "Hidden"}</span></div>
          {selected.description && <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{selected.description}</p>}
          <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-muted/45 p-3"><p className="text-[11px] text-muted-foreground">Products</p><p className="mt-1 text-xl font-bold">{selected._count?.products ?? 0}</p></div><div className="rounded-xl bg-muted/45 p-3"><p className="text-[11px] text-muted-foreground">Visibility</p><p className="mt-1 text-sm font-semibold">{selected.isActive ? "Storefront" : "Hidden"}</p></div></div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row"><Button onClick={() => startEdit(selected)} variant="outline" className="h-10 flex-1 rounded-lg"><Pencil size={14} className="mr-2"/> Edit</Button><Button onClick={() => void toggleActive(selected)} variant="outline" className="h-10 flex-1 rounded-lg">{selected.isActive ? <ToggleLeft size={15} className="mr-2"/> : <ToggleRight size={15} className="mr-2"/>}{selected.isActive ? "Hide category" : "Activate"}</Button></div>
          {selected.isActive && (selected._count?.products ?? 0) > 0 && <p className="mt-3 text-[11px] text-muted-foreground">The backend prevents hiding a category while it still contains active products. Move or deactivate those products first.</p>}
        </section>}
        {!selected && !editing && <section className="flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-border/60 bg-card p-6 text-center shadow-sm"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0D62F1]/10 text-[#0D62F1]"><FolderTree size={19}/></span><h3 className="mt-3 text-sm font-semibold">Choose a category</h3><p className="mt-1 max-w-[230px] text-xs text-muted-foreground">Select an existing category to review, edit or change its storefront visibility.</p></section>}
      </aside>
    </div>
  </div>;
}
