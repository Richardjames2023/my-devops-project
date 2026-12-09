"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Archive, ArrowLeft, RotateCcw, Trash2, FolderTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ArchivedCategory, CATEGORY_ARCHIVE_STORAGE_KEY, CATEGORY_STORAGE_KEY, readStored, writeStored } from "@/lib/category-archive";

type Category = Omit<ArchivedCategory, "archivedAt">;

function descendantsOf(id: string, items: ArchivedCategory[]) {
  const found = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const parent = queue.shift()!;
    items.filter(item => item.parentId === parent).forEach(child => {
      if (!found.has(child.id)) { found.add(child.id); queue.push(child.id); }
    });
  }
  return found;
}

export default function ArchivePage() {
  const [items, setItems] = useState<ArchivedCategory[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [ready, setReady] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ArchivedCategory | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setItems(readStored<ArchivedCategory[]>(CATEGORY_ARCHIVE_STORAGE_KEY, []));
    setCategories(readStored<Category[]>(CATEGORY_STORAGE_KEY, []));
    setReady(true);
  }, []);
  useEffect(() => { if (ready) writeStored(CATEGORY_ARCHIVE_STORAGE_KEY, items); }, [items, ready]);
  useEffect(() => { if (ready) writeStored(CATEGORY_STORAGE_KEY, categories); }, [categories, ready]);

  const roots = useMemo(() => items.filter(item => !item.parentId || !items.some(parent => parent.id === item.parentId)), [items]);

  function restore(item: ArchivedCategory) {
    const ids = new Set([item.id, ...descendantsOf(item.id, items)]);
    const restoring = items.filter(category => ids.has(category.id)).map(category => { const restored = { ...category }; delete restored.archivedAt; return restored; });
    setCategories(current => [...current.filter(category => !ids.has(category.id)), ...restoring]);
    setItems(current => current.filter(category => !ids.has(category.id)));
    setNotice(restoring.length > 1 ? `${restoring.length} categories restored.` : "Category restored.");
  }

  function permanentlyDelete(item: ArchivedCategory) {
    const hasChildren = items.some(category => category.parentId === item.id);
    if (item.productCount > 0 || hasChildren) return;
    setItems(current => current.filter(category => category.id !== item.id));
    setPendingDelete(null);
    setNotice("Category permanently deleted from this local archive.");
  }

  if (!ready) return <div className="p-8 text-sm text-muted-foreground">Loading archive…</div>;

  return <main className="mx-auto w-full max-w-[1200px] space-y-6 pb-12 pt-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><Link href="/categories" className="mb-3 inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft size={14}/> Back to categories</Link><div className="flex items-center gap-2 text-xs text-muted-foreground"><Archive size={14}/> Catalogue</div><h1 className="mt-2 text-3xl font-bold tracking-tight">Archive</h1><p className="mt-2 max-w-xl text-sm text-muted-foreground">Restore archived categories or permanently remove categories you no longer need.</p></div>
      <div className="rounded-xl bg-card px-4 py-3 shadow-sm"><p className="text-[10px] text-muted-foreground">Archived categories</p><p className="mt-1 text-2xl font-semibold tabular-nums">{items.length}</p></div>
    </div>
    {notice&&<div role="status" className="rounded-xl bg-emerald-500/10 px-4 py-3 text-xs text-emerald-600">{notice}</div>}
    {roots.length===0?<section className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl bg-card p-8 text-center shadow-sm"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><Archive size={23}/></span><h2 className="mt-4 text-base font-semibold">Archive is empty</h2><p className="mt-2 max-w-sm text-xs leading-relaxed text-muted-foreground">Categories you move to Archive will appear here. You can restore them or permanently delete them.</p></section>:<section className="space-y-3">
      {roots.map(item=>{const descendants=descendantsOf(item.id,items);const branch=[item,...items.filter(child=>descendants.has(child.id))];const blocked=item.productCount>0||items.some(child=>child.parentId===item.id);return <article key={item.id} className="rounded-2xl bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex min-w-0 items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"><FolderTree size={18}/></span><div className="min-w-0"><h2 className="font-semibold">{item.name}</h2><p className="mt-1 text-xs text-muted-foreground">/{item.slug} · Archived {new Date(item.archivedAt).toLocaleDateString()}</p><p className="mt-2 text-[11px] text-muted-foreground">{branch.length} categories in this branch · {branch.reduce((sum,category)=>sum+category.productCount,0)} products retained</p></div></div>
          <div className="flex flex-wrap gap-2"><Button onClick={()=>restore(item)} className="h-9 rounded-xl bg-[#0D62F1] text-white hover:bg-blue-700"><RotateCcw size={14} className="mr-2"/> Restore branch</Button><Button variant="ghost" disabled={blocked} onClick={()=>setPendingDelete(item)} className="h-9 rounded-xl text-rose-600 hover:bg-rose-500/10 disabled:opacity-40"><Trash2 size={14} className="mr-2"/> Delete permanently</Button></div>
        </div>
        {branch.length>1&&<div className="mt-4 space-y-2 border-l border-muted pl-4">{branch.slice(1).sort((a,b)=>a.name.localeCompare(b.name)).map(child=>{const hasChildren=items.some(candidate=>candidate.parentId===child.id);const cannotDelete=hasChildren||child.productCount>0;return <div key={child.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/25 px-3 py-2.5"><div className="min-w-0"><p className="text-xs font-medium">{child.name}</p><p className="mt-0.5 text-[10px] text-muted-foreground">{child.productCount} products · {hasChildren?"Contains subcategories":"No subcategories"}</p></div><Button variant="ghost" disabled={cannotDelete} onClick={()=>setPendingDelete(child)} className="h-8 rounded-lg text-[11px] text-rose-600 hover:bg-rose-500/10 disabled:opacity-40"><Trash2 size={13} className="mr-1.5"/> Delete permanently</Button></div>})}</div>}
        {blocked&&<p className="mt-3 text-[10px] text-muted-foreground">Permanently delete nested categories from the bottom up. Categories with products cannot be permanently deleted.</p>}
      </article>})}
    </section>}
    {pendingDelete&&<div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"><section role="alertdialog" aria-modal="true" aria-labelledby="archive-delete-title" className="w-full max-w-[420px] rounded-2xl bg-card p-6 shadow-2xl"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600"><Trash2 size={19}/></span><h2 id="archive-delete-title" className="mt-4 text-lg font-semibold">Permanently delete category?</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground"><strong className="text-foreground">{pendingDelete.name}</strong> will be permanently removed. This cannot be undone.</p><div className="mt-6 flex gap-3"><Button variant="secondary" onClick={()=>setPendingDelete(null)} className="h-10 flex-1 rounded-xl">Cancel</Button><Button onClick={()=>permanentlyDelete(pendingDelete)} className="h-10 flex-1 rounded-xl bg-rose-600 text-white hover:bg-rose-700">Delete permanently</Button></div></section></div>}
  </main>;
}
