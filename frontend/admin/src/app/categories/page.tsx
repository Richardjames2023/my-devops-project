"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle, ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight,
  FolderTree, GripVertical, Layers3, Package, Pencil, Plus, Search, Archive,
  ToggleLeft, ToggleRight, X, MoreHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ArchivedCategory, CATEGORY_ARCHIVE_STORAGE_KEY, readStored, writeStored } from "@/lib/category-archive";
import { useStaffSession } from "@/lib/staff-session";

type Category = {
  id: string;
  name: string;
  slug: string;
  description: string;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
};

type CategoryForm = { name: string; slug: string; description: string; parentId: string | null };
type CategoryMetricFilter = "ALL" | "TOP_LEVEL" | "SUBCATEGORIES" | "ACTIVE" | "HIDDEN" | "WITH_PRODUCTS" | "WITHOUT_PRODUCTS" | "MOST_PRODUCTS";

const seedCategories: Category[] = [
  { id: "c1", name: "Home & living", slug: "home-living", description: "Thoughtful essentials for every room in your home.", parentId: null, sortOrder: 0, isActive: true, productCount: 240 },
  { id: "c2", name: "Home décor", slug: "home-decor", description: "", parentId: "c1", sortOrder: 0, isActive: true, productCount: 30 },
  { id: "c3", name: "Furniture", slug: "furniture", description: "", parentId: "c1", sortOrder: 1, isActive: true, productCount: 21 },
  { id: "c4", name: "Storage & organisation", slug: "storage-organisation", description: "", parentId: "c1", sortOrder: 2, isActive: true, productCount: 24 },
  { id: "c5", name: "Cleaning", slug: "cleaning", description: "", parentId: "c1", sortOrder: 3, isActive: true, productCount: 18 },
  { id: "c6", name: "Party supplies", slug: "party-supplies", description: "", parentId: "c1", sortOrder: 4, isActive: true, productCount: 12 },
  { id: "c7", name: "Garden & outdoor", slug: "garden-outdoor", description: "Make the most of your outdoor space.", parentId: null, sortOrder: 1, isActive: true, productCount: 132 },
  { id: "c8", name: "Outdoor décor", slug: "outdoor-decor", description: "", parentId: "c7", sortOrder: 0, isActive: true, productCount: 32 },
  { id: "c9", name: "Insect shelters", slug: "insect-shelters", description: "", parentId: "c7", sortOrder: 1, isActive: true, productCount: 17 },
  { id: "c10", name: "Weekend outdoors", slug: "weekend-outdoors", description: "", parentId: "c7", sortOrder: 2, isActive: true, productCount: 29 },
  { id: "c11", name: "Camping gear", slug: "camping-gear", description: "", parentId: "c10", sortOrder: 0, isActive: true, productCount: 18 },
  { id: "c12", name: "Tents & shelters", slug: "tents-shelters", description: "", parentId: "c11", sortOrder: 0, isActive: true, productCount: 9 },
  { id: "c13", name: "Electrical & lighting", slug: "electrical-lighting", description: "", parentId: null, sortOrder: 2, isActive: true, productCount: 67 },
  { id: "c14", name: "Kitchen & dining", slug: "kitchen-dining", description: "", parentId: null, sortOrder: 3, isActive: true, productCount: 112 },
  { id: "c15", name: "Appliances & food preparation", slug: "appliances-food-preparation", description: "", parentId: "c14", sortOrder: 0, isActive: true, productCount: 54 },
  { id: "c16", name: "Food storage", slug: "food-storage", description: "", parentId: "c14", sortOrder: 1, isActive: true, productCount: 27 },
  { id: "c17", name: "Bakeware", slug: "bakeware", description: "", parentId: "c14", sortOrder: 2, isActive: true, productCount: 16 },
  { id: "c18", name: "Tools & hardware", slug: "tools-hardware", description: "", parentId: null, sortOrder: 4, isActive: true, productCount: 51 },
  { id: "c19", name: "Tool accessories", slug: "tool-accessories", description: "", parentId: "c18", sortOrder: 0, isActive: true, productCount: 17 },
  { id: "c20", name: "Workshop equipment", slug: "workshop-equipment", description: "", parentId: "c18", sortOrder: 1, isActive: true, productCount: 13 },
  { id: "c21", name: "Bags & luggage", slug: "bags-luggage", description: "", parentId: null, sortOrder: 5, isActive: true, productCount: 96 },
  { id: "c22", name: "Backpacks", slug: "backpacks", description: "", parentId: "c21", sortOrder: 0, isActive: true, productCount: 35 },
  { id: "c23", name: "Bike backpacks", slug: "bike-backpacks", description: "", parentId: "c22", sortOrder: 0, isActive: true, productCount: 18 },
  { id: "c24", name: "Children's backpacks", slug: "childrens-backpacks", description: "", parentId: "c22", sortOrder: 1, isActive: true, productCount: 17 },
  { id: "c25", name: "Personal care", slug: "personal-care", description: "", parentId: null, sortOrder: 6, isActive: true, productCount: 41 },
  { id: "c26", name: "Office & stationery", slug: "office-stationery", description: "", parentId: null, sortOrder: 7, isActive: true, productCount: 41 },
];

const emptyForm: CategoryForm = { name: "", slug: "", description: "", parentId: null };
const slugify = (value: string) => value.toLowerCase().trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function getDepth(category: Category, categories: Category[]): number {
  let depth = 1;
  let parentId = category.parentId;
  const visited = new Set<string>([category.id]);
  while (parentId) {
    if (visited.has(parentId)) break;
    visited.add(parentId);
    const parent = categories.find(item => item.id === parentId);
    if (!parent) break;
    depth += 1;
    parentId = parent.parentId;
  }
  return depth;
}

function descendantsOf(id: string, categories: Category[]): Set<string> {
  const result = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const parentId = queue.shift()!;
    for (const child of categories.filter(item => item.parentId === parentId)) {
      if (!result.has(child.id)) { result.add(child.id); queue.push(child.id); }
    }
  }
  return result;
}

export default function CategoriesPage() {
  const { request } = useStaffSession();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [archivedCategories, setArchivedCategories] = useState<ArchivedCategory[]>([]);
  const [pendingArchive, setPendingArchive] = useState<Category | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>("c1");
  const [form, setForm] = useState<CategoryForm>(emptyForm);
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState("");
  const [metricFilter, setMetricFilter] = useState<CategoryMetricFilter>("ALL");
  const [navFilter, setNavFilter] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set<string>());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setArchivedCategories(readStored<ArchivedCategory[]>(CATEGORY_ARCHIVE_STORAGE_KEY, []));
  }, []);
  useEffect(() => { writeStored(CATEGORY_ARCHIVE_STORAGE_KEY, archivedCategories); }, [archivedCategories]);

  async function loadCategories() {
    setLoading(true);
    try {
      const response = await request("/api/v1/categories/admin");
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Unable to load categories.");
      const rows = (payload.categories || []).map((item: any) => ({
        id: item.id, name: item.name, slug: item.slug, description: item.description || "",
        parentId: item.parentId ?? null, sortOrder: item.sortOrder ?? 0,
        isActive: item.isActive, productCount: item._count?.products ?? item.productCount ?? 0,
      })) as Category[];
      setCategories(rows);
      setSelectedId(current => current && rows.some(item => item.id === current) ? current : rows[0]?.id ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load categories.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void loadCategories(); }, [request]);

  const selected = categories.find(item => item.id === selectedId) ?? null;
  const productCategoryHref = selected ? (() => { const scope = [selected, ...categories.filter(item => descendantsOf(selected.id, categories).has(item.id))]; const params = new URLSearchParams(); scope.forEach(item => params.append("category", item.name)); return `/products?${params.toString()}`; })() : "/products";
  const activeCount = categories.filter(item => item.isActive).length;
  const hiddenCount = categories.length - activeCount;
  const productCount = categories.reduce((sum, item) => sum + item.productCount, 0);
  const topLevel = categories.filter(item => item.parentId === null).sort((a,b) => a.sortOrder-b.sortOrder);
  const topLevelCount = topLevel.length;
  const subcategoryCount = categories.length - topLevelCount;
  const categoriesWithProducts = categories.filter(item => item.productCount > 0).length;
  const categoriesWithoutProducts = categories.length - categoriesWithProducts;
  const metricMatchingIds = useMemo(() => {
    if (metricFilter === "ALL") return null;
    const mostProductCategories = new Set([...categories].sort((a,b) => b.productCount-a.productCount).slice(0,10).map(item => item.id));
    const matches = categories.filter(item => {
      if (metricFilter === "TOP_LEVEL") return item.parentId === null;
      if (metricFilter === "SUBCATEGORIES") return item.parentId !== null;
      if (metricFilter === "ACTIVE") return item.isActive;
      if (metricFilter === "HIDDEN") return !item.isActive;
      if (metricFilter === "WITH_PRODUCTS") return item.productCount > 0;
      if (metricFilter === "WITHOUT_PRODUCTS") return item.productCount === 0;
      if (metricFilter === "MOST_PRODUCTS") return mostProductCategories.has(item.id);
      return true;
    });
    const visible = new Set(matches.map(item => item.id));
    for (const item of matches) {
      let parentId = item.parentId;
      while (parentId) {
        visible.add(parentId);
        parentId = categories.find(category => category.id === parentId)?.parentId ?? null;
      }
    }
    return visible;
  }, [categories, metricFilter]);
  const matchingIds = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return null;
    const matches = categories.filter(item => [item.name,item.slug,item.description].some(value => value.toLowerCase().includes(term)));
    const visible = new Set(matches.map(item => item.id));
    for (const item of matches) {
      let parentId = item.parentId;
      while (parentId) {
        visible.add(parentId);
        parentId = categories.find(category => category.id === parentId)?.parentId ?? null;
      }
    }
    return visible;
  }, [categories, search]);

  function beginCreate(parentId: string | null = null) {
    setSelectedId(null);
    setForm({ ...emptyForm, parentId });
    setEditing(true);
    setError("");
    setNotice("");
  }
  function beginEdit(category: Category) {
    setSelectedId(category.id);
    setForm({ name: category.name, slug: category.slug, description: category.description, parentId: category.parentId });
    setEditing(true);
    setError("");
    setNotice("");
  }
  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const name = form.name.trim();
    const slug = slugify(form.slug || name);
    if (!name || !slug) { setError("Enter a category name and URL slug."); return; }
    if (categories.some(item => item.id !== selectedId && (item.name.toLowerCase() === name.toLowerCase() || item.slug === slug))) { setError("A category with this name or slug already exists."); return; }
    const parent = form.parentId ? categories.find(item => item.id === form.parentId) : null;
    if (form.parentId && !parent) { setError("Choose a valid parent category."); return; }
    if (parent && !parent.isActive) { setError("Choose an active parent category."); return; }
    const current = categories.find(item => item.id === selectedId);
    const nextDepth = parent ? getDepth(parent, categories) + 1 : 1;
    const childDepth = current ? Math.max(0, ...[...descendantsOf(current.id,categories)].map(id => getDepth(categories.find(item => item.id === id)!,categories)-getDepth(current,categories))) : 0;
    if (nextDepth + childDepth > 4) { setError("Categories can be nested up to four levels."); return; }
    if (current && form.parentId && descendantsOf(current.id,categories).has(form.parentId)) { setError("A category cannot be moved inside its own subcategory."); return; }
    setSaving(true); setError("");
    try {
      const siblings = categories.filter(item => item.parentId === form.parentId && item.id !== selectedId);
      const body = { name, slug, description: form.description.trim() || null, parentId: form.parentId, sortOrder: current?.sortOrder ?? siblings.length };
      const response = await request(current ? "/api/v1/categories/" + current.id : "/api/v1/categories", { method: current ? "PATCH" : "POST", body: JSON.stringify(body) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Unable to save category.");
      await loadCategories(); setSelectedId(payload.category?.id || current?.id || null); setEditing(false);
      setNotice(current ? "Category updated successfully." : "Category created successfully.");
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Unable to save category."); }
    finally { setSaving(false); }
  }

  async function moveCategory(category: Category, direction: -1 | 1) {
    const siblings = categories.filter(item => item.parentId === category.parentId).sort((a,b) => a.sortOrder-b.sortOrder);
    const index = siblings.findIndex(item => item.id === category.id); const target = siblings[index + direction];
    if (!target || saving) return;
    setSaving(true); setError("");
    try {
      const first = await request("/api/v1/categories/" + category.id, { method: "PATCH", body: JSON.stringify({ sortOrder: target.sortOrder }) });
      if (!first.ok) throw new Error("Unable to save category order.");
      const second = await request("/api/v1/categories/" + target.id, { method: "PATCH", body: JSON.stringify({ sortOrder: category.sortOrder }) });
      if (!second.ok) throw new Error("Unable to save category order.");
      await loadCategories();
    } catch (moveError) { setError(moveError instanceof Error ? moveError.message : "Unable to reorder categories."); await loadCategories(); }
    finally { setSaving(false); }
  }

  async function toggleCategory(category: Category) {
    if (saving) return; setSaving(true); setError("");
    try {
      const response = await request("/api/v1/categories/" + category.id + "/status", { method: "PATCH", body: JSON.stringify({ isActive: !category.isActive }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Unable to update category visibility.");
      await loadCategories(); setNotice(category.isActive ? category.name + " is now hidden." : category.name + " is now active.");
    } catch (toggleError) { setError(toggleError instanceof Error ? toggleError.message : "Unable to update category visibility."); }
    finally { setSaving(false); }
  }

  function archiveCategory(_category: Category) {
    setError("Persistent category archiving is not yet supported by the backend. Use Hide to deactivate a category without removing its record.");
    setPendingArchive(null);
  }

  function renderTree(parentId: string | null, depth = 1): React.ReactNode {
    return categories.filter(item => item.parentId === parentId).sort((a,b)=>a.sortOrder-b.sortOrder || a.name.localeCompare(b.name)).filter(item => !matchingIds || matchingIds.has(item.id)).filter(item => !metricMatchingIds || metricMatchingIds.has(item.id)).filter(item => parentId !== null || !navFilter || item.id === navFilter).map(category => {
      const children = categories.some(item => item.parentId === category.id);
      const isExpanded = search ? true : expanded.has(category.id);
      const siblings = categories.filter(item => item.parentId === category.parentId).sort((a,b)=>a.sortOrder-b.sortOrder);
      const siblingIndex = siblings.findIndex(item => item.id === category.id);
      return <div key={category.id}>
        <div className={`group flex items-center gap-2 rounded-xl px-2.5 py-2.5 transition-colors ${selectedId===category.id ? "bg-[#0D62F1]/10 shadow-sm" : "bg-muted/20 hover:bg-muted/45"}`} style={{ marginLeft: (depth-1)*18 }}>
          <GripVertical size={13} className="shrink-0 text-muted-foreground/45"/>
          <button type="button" onClick={()=>setExpanded(current=>{const next=new Set(current);if(next.has(category.id)){next.delete(category.id);}else{next.add(category.id);}return next;})} disabled={!children} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-20" aria-label={children ? (isExpanded?"Collapse":"Expand")+` ${category.name}` : "No subcategories"}>{children?<ChevronDown size={14} className={isExpanded?"":"-rotate-90"}/>:<span className="h-1 w-1 rounded-full bg-muted-foreground/40"/>}</button>
          <button type="button" onClick={()=>{setSelectedId(category.id);setEditing(false);setError("");}} className="min-w-0 flex-1 text-left">
            <span className="flex flex-wrap items-center gap-2"><span className="truncate text-xs font-semibold">{category.name}</span>{depth===1&&<span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700">Header {category.sortOrder+1}</span>}<span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${category.isActive?"bg-emerald-500/10 text-emerald-600":"bg-muted text-muted-foreground"}`}>{category.isActive?"Active":"Hidden"}</span></span>
            <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">Level {depth} · {category.productCount} products · {categories.filter(item=>item.parentId===category.id).length} subcategories</span>
          </button>
          <div className="hidden items-center gap-1 sm:flex">
            <button type="button" onClick={()=>moveCategory(category,-1)} disabled={siblingIndex===0} className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30" aria-label={`Move ${category.name} up`}><ArrowUp size={12}/></button>
            <button type="button" onClick={()=>moveCategory(category,1)} disabled={siblingIndex===siblings.length-1} className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30" aria-label={`Move ${category.name} down`}><ArrowDown size={12}/></button>
          </div>
          <button type="button" onClick={()=>beginEdit(category)} className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Edit ${category.name}`}><Pencil size={12}/></button>
          {depth<4&&<button type="button" onClick={()=>beginCreate(category.id)} className="flex h-7 w-7 items-center justify-center rounded-lg text-[#0D62F1] hover:bg-[#0D62F1]/10" aria-label={`Add subcategory under ${category.name}`}><Plus size={14}/></button>}
        </div>
        {children&&<div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${isExpanded?"grid-rows-[1fr] opacity-100":"grid-rows-[0fr] opacity-0"}`}><div className="min-h-0 overflow-hidden"><div className="mt-1 space-y-1 pl-1">{renderTree(category.id,depth+1)}</div></div></div>}
      </div>;
    });
  }

  return <div className="mx-auto w-full max-w-[1600px] space-y-5 pb-12 pt-5">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="space-y-2"><div className="flex items-center gap-2 text-xs text-muted-foreground"><Layers3 size={14}/> Catalogue <ChevronRight size={12}/> <span className="text-foreground">Categories</span></div><h1 className="text-3xl font-bold tracking-tight">Categories</h1><p className="max-w-2xl text-sm text-muted-foreground">Manage category hierarchy and storefront visibility.</p></div>
      <div className="flex flex-wrap gap-2"><Button asChild variant="outline" className="h-10 rounded-xl"><Link href="/archive"><Archive size={15} className="mr-2"/> Archive <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[10px]">{archivedCategories.length}</span></Link></Button><Button onClick={()=>beginCreate(null)} className="h-10 rounded-xl bg-[#0D62F1] px-4 text-white hover:bg-blue-700"><Plus size={15} className="mr-2"/> New category</Button></div>
    </div>

    <section className="grid gap-4 md:grid-cols-3">
      {([
        { key: "categories", label: "Total categories", value: categories.length, detail: "Across all hierarchy levels", note: `${topLevelCount} top level · ${subcategoryCount} nested`, icon: <FolderTree size={17}/>, options: [{ value: "ALL" as const, label: "All categories" }, { value: "TOP_LEVEL" as const, label: "Top-level categories" }, { value: "SUBCATEGORIES" as const, label: "Subcategories" }] },
        { key: "active", label: "Active categories", value: activeCount, detail: "Visible in the storefront", note: `${hiddenCount} hidden`, icon: <ToggleRight size={17}/>, options: [{ value: "ACTIVE" as const, label: "Active categories" }, { value: "HIDDEN" as const, label: "Hidden categories" }] },
        { key: "products", label: "Products across categories", value: productCount, detail: "Product assignments across the tree", note: `${categoriesWithProducts} with products · ${categoriesWithoutProducts} empty`, icon: <Package size={17}/>, options: [{ value: "WITH_PRODUCTS" as const, label: "Categories with products" }, { value: "WITHOUT_PRODUCTS" as const, label: "Categories without products" }, { value: "MOST_PRODUCTS" as const, label: "Top 10 by product count" }] },
      ]).map(metric => <article key={metric.key} className="group min-w-0 rounded-2xl bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted/70 text-muted-foreground">{metric.icon}</span><span className="truncate text-xs font-semibold tracking-wide text-muted-foreground">{metric.label}</span></div>
          <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label={`Filter by ${metric.label}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/40"><MoreHorizontal size={18}/></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-56 rounded-xl border-0 p-1.5 shadow-xl"><DropdownMenuLabel className="px-2 py-2 text-[11px] text-muted-foreground">Filter category tree</DropdownMenuLabel>{metric.options.map(option => <DropdownMenuItem key={option.value} onSelect={() => setMetricFilter(option.value)} className="cursor-pointer rounded-lg text-xs">{metricFilter === option.value ? "✓ " : ""}{option.label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
        </div>
        <div className="mt-4 flex items-end justify-between gap-2"><p className="text-3xl font-bold tracking-tight tabular-nums">{metric.value.toLocaleString("en-NG")}</p><span className="mb-1 max-w-[58%] truncate rounded-full bg-muted/70 px-2 py-1 text-[10px] font-semibold text-muted-foreground">{metric.note}</span></div>
        <p className="mt-2 text-[11px] text-muted-foreground">{metric.detail}</p>
      </article>)}
    </section>
    {metricFilter !== "ALL" && <div className="flex items-center gap-2 text-xs text-muted-foreground"><span>Showing filtered categories</span><button type="button" onClick={() => setMetricFilter("ALL")} className="font-semibold text-[#0D62F1] hover:underline">Clear filter</button></div>}

    <section className="rounded-2xl bg-card p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">Storefront navigation preview</h2><p className="mt-1 text-[11px] text-muted-foreground">A preview of your top-level category links</p></div><span className="text-[10px] text-muted-foreground">Preview only</span></div>
      <div className="mt-3 flex min-w-0 items-center gap-2 border-t border-border/40 pt-3">
        <span className="mr-1 shrink-0 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Shop header</span>
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button type="button" onClick={()=>{setNavFilter(null);setError("");}} aria-pressed={navFilter===null} className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-semibold transition-colors ${navFilter===null?"bg-[#0D62F1] text-white":"bg-muted/60 text-foreground hover:bg-muted"}`}>All</button>
          {topLevel.filter(item=>item.isActive).map(item=><button key={item.id} type="button" onClick={()=>{setNavFilter(current=>current===item.id?null:item.id);setSelectedId(item.id);setEditing(false);setError("");}} aria-pressed={navFilter===item.id} className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-semibold transition-colors ${navFilter===item.id?"bg-[#0D62F1] text-white":"bg-muted/60 text-foreground hover:bg-muted"}`}>{item.name}</button>)}
        </div>
      </div>
    </section>

    {error&&<div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-600"><AlertCircle size={15} className="mt-0.5 shrink-0"/>{error}<button onClick={()=>setError("")} className="ml-auto" aria-label="Dismiss"><X size={14}/></button></div>}
    {notice&&<div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-600"><Check size={15}/>{notice}<button onClick={()=>setNotice("")} className="ml-auto" aria-label="Dismiss"><X size={14}/></button></div>}

    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.8fr)]">
      <section className="min-w-0 rounded-2xl bg-card p-3 shadow-sm sm:p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><h2 className="text-sm font-semibold">Category tree</h2><p className="mt-1 text-[11px] text-muted-foreground">{categories.length} categories · up to four levels deep</p></div><div className="relative w-full sm:max-w-[250px]"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search categories..." className="h-9 rounded-lg border-0 bg-muted/55 pl-8 text-xs"/></div></div>
        <div className="mt-4 space-y-2">{topLevel.length?renderTree(null):<div className="py-12 text-center text-xs text-muted-foreground">No categories yet. Create your first category.</div>}</div>
        <p className="mt-4 pt-3 text-[10px] text-muted-foreground">Changes here are local to this preview. Reordering and nesting update the category tree immediately.</p>
      </section>

      <aside className="min-w-0">
        {selected&&!editing?<section className="sticky top-5 space-y-5 rounded-2xl bg-card p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Selected category · Level {getDepth(selected,categories)}</p><h3 className="mt-2 text-xl font-semibold tracking-tight">{selected.name}</h3><p className="mt-1 text-xs text-muted-foreground">/{selected.slug}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${selected.isActive?"bg-emerald-500/10 text-emerald-600":"bg-muted text-muted-foreground"}`}>{selected.isActive?"Active":"Hidden"}</span></div>
          <div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-muted/35 p-4"><p className="text-[10px] text-muted-foreground">Products</p><p className="mt-2 text-2xl font-bold tabular-nums">{selected.productCount}</p></div><div className="rounded-xl bg-muted/35 p-4"><p className="text-[10px] text-muted-foreground">Subcategories</p><p className="mt-2 text-2xl font-bold tabular-nums">{categories.filter(item=>item.parentId===selected.id).length}</p></div></div>
          <div className="space-y-2"><p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Category details</p><div className="rounded-xl bg-muted/25 p-4"><p className="text-xs leading-relaxed text-muted-foreground">{selected.description||"No description has been added yet."}</p><div className="mt-3 flex items-center justify-between text-[11px]"><span className="text-muted-foreground">Parent category</span><span className="font-medium">{selected.parentId?categories.find(item=>item.id===selected.parentId)?.name:"Top level"}</span></div><div className="mt-2 flex items-center justify-between text-[11px]"><span className="text-muted-foreground">URL slug</span><span className="font-medium">{selected.slug}</span></div></div></div>
          <Link href={productCategoryHref} className="group flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#0D62F1]/20 via-[#0D62F1]/10 to-cyan-500/10 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"><span className="flex min-w-0 items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0D62F1] text-white shadow-lg shadow-blue-600/20"><Package size={18}/></span><span className="min-w-0"><span className="block text-sm font-semibold text-foreground">View products</span><span className="mt-0.5 block text-[11px] text-muted-foreground">This category and its subcategories</span></span></span><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0D62F1] text-white transition-transform group-hover:translate-x-1"><ChevronRight size={16}/></span></Link>
          <div className="flex flex-wrap gap-2"><Button onClick={()=>beginEdit(selected)} className="h-10 flex-1 rounded-xl bg-[#0D62F1] text-xs text-white hover:bg-blue-700"><Pencil size={13} className="mr-2"/> Edit category</Button><Button variant="secondary" onClick={()=>toggleCategory(selected)} className="h-10 flex-1 rounded-xl text-xs">{selected.isActive?<ToggleLeft size={14} className="mr-2"/>:<ToggleRight size={14} className="mr-2"/>}{selected.isActive?"Hide":"Activate"}</Button><Button variant="ghost" onClick={()=>setPendingArchive(selected)} className="h-10 rounded-xl px-3 text-rose-600 hover:bg-rose-500/10 hover:text-rose-700" aria-label="Move category to archive" title="Move to archive"><Archive size={14}/></Button></div>
          <p className="text-[10px] leading-relaxed text-muted-foreground">Hiding a category also hides its descendants. Archiving moves the entire category branch to Archive, where it can be restored or permanently deleted.</p>
        </section>:<section className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl bg-card p-7 text-center shadow-sm"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0D62F1]/10 text-[#0D62F1]"><FolderTree size={20}/></span><h3 className="mt-4 text-sm font-semibold">Select a category</h3><p className="mt-2 max-w-[230px] text-xs leading-relaxed text-muted-foreground">Choose an item in the tree to view its details, product count and storefront settings.</p></section>}
      </aside>
    </div>
    {pendingArchive&&<div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4" role="presentation">
      <section role="alertdialog" aria-modal="true" aria-labelledby="archive-confirm-title" className="w-full max-w-[420px] rounded-2xl bg-card p-6 shadow-2xl">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500"><Archive size={20}/></div>
        <h2 id="archive-confirm-title" className="mt-4 text-lg font-semibold">Move category to Archive?</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><strong className="text-foreground">{pendingArchive.name}</strong> and all its nested subcategories will be moved to Archive. Products and category details will be retained. You can restore them or permanently delete them from Archive.</p>
        <div className="mt-6 flex gap-3"><Button variant="secondary" onClick={()=>setPendingArchive(null)} className="h-10 flex-1 rounded-xl">Cancel</Button><Button onClick={()=>archiveCategory(pendingArchive)} className="h-10 flex-1 rounded-xl bg-[#0D62F1] text-white hover:bg-blue-700">Move to Archive</Button></div>
      </section>
    </div>}
    <Sheet open={editing} onOpenChange={open=>{if(!open){setEditing(false);setError("");}}}>
      <SheetContent side="right" className="w-full overflow-y-auto border-0 p-0 sm:max-w-[520px]">
        <SheetHeader className="px-6 pb-5 pt-7 text-left"><SheetTitle className="text-xl font-semibold">{selectedId?"Edit category":"New category"}</SheetTitle><SheetDescription>Add a top-level category or place it under an existing parent.</SheetDescription></SheetHeader>
        <form onSubmit={saveCategory} className="mx-auto flex w-full max-w-[520px] flex-col">
          <div className="space-y-5 px-6 pb-6">
            {error&&<div role="alert" className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-600">{error}</div>}
            <label className="block space-y-2 text-xs font-medium">Category name<Input required autoFocus value={form.name} onChange={event=>setForm(current=>({...current,name:event.target.value,slug:!current.slug||current.slug===slugify(current.name)?slugify(event.target.value):current.slug}))} placeholder="e.g. Home & living" className="h-11 rounded-xl border-0 bg-muted/55"/></label>
            <label className="block space-y-2 text-xs font-medium">URL slug<Input required value={form.slug} onChange={event=>setForm(current=>({...current,slug:slugify(event.target.value)}))} placeholder="home-living" className="h-11 rounded-xl border-0 bg-muted/55"/></label>
            <label className="block space-y-2 text-xs font-medium">Parent category <span className="font-normal text-muted-foreground">· optional</span>
              <Select value={form.parentId??"none"} onValueChange={value=>setForm(current=>({...current,parentId:value==="none"?null:value}))}>
                <SelectTrigger className="h-11 w-full rounded-xl border-0 bg-muted/55 text-xs shadow-none focus:ring-2 focus:ring-[#0D62F1]/20"><SelectValue placeholder="Choose a parent category (optional)"/></SelectTrigger>
                <SelectContent className="max-h-[300px] rounded-xl border-0 shadow-xl"><SelectItem value="none" className="rounded-lg text-xs">Top level</SelectItem>{categories.filter(item=>item.id!==selectedId&&!descendantsOf(selectedId??"",categories).has(item.id)&&getDepth(item,categories)<4).sort((a,b)=>a.name.localeCompare(b.name)).map(item=><SelectItem key={item.id} value={item.id} className="rounded-lg text-xs">{"— ".repeat(getDepth(item,categories)-1)}{item.name}</SelectItem>)}</SelectContent>
              </Select><span className="block text-[10px] font-normal text-muted-foreground">Leave this empty to create a top-level category. Nested categories support up to four levels.</span>
            </label>
            <label className="block space-y-2 text-xs font-medium">Description <span className="font-normal text-muted-foreground">· optional</span><Textarea value={form.description} onChange={event=>setForm(current=>({...current,description:event.target.value}))} rows={4} placeholder="Add a category description (optional)" className="resize-none rounded-xl border-0 bg-muted/55"/></label>
          </div>
          <div className="sticky bottom-0 flex items-center gap-3 border-t border-border/50 bg-background/95 px-6 py-5 backdrop-blur"><Button type="button" variant="secondary" onClick={()=>{setEditing(false);setError("");}} className="h-11 flex-1 rounded-xl">Cancel</Button><Button type="submit" disabled={!form.name.trim()} className="h-11 flex-1 rounded-xl bg-[#0D62F1] text-white hover:bg-blue-700"><Check size={14} className="mr-2"/>{selectedId?"Save changes":"Create category"}</Button></div>
          <p className="px-6 pb-4 pt-2 text-center text-[10px] text-muted-foreground">Changes are local to this preview and are not saved to the backend.</p>
        </form>
      </SheetContent>
    </Sheet>
    <p className="text-center text-[10px] text-muted-foreground">Local preview · changes reset when you refresh</p>
  </div>;
}
