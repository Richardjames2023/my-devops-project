"use client";
import Link from "next/link";
import { Activity, ArrowDownUp, Boxes, ClipboardCheck, MapPin, PackageSearch, ScanLine, ShieldCheck, Truck, Warehouse } from "lucide-react";
const items=[
["Stock availability","On-hand, reserved and sellable quantities by location.","/inventory/reports",Boxes],
["Low stock","Products at or below their replenishment threshold.","/inventory/low-stock",PackageSearch],
["Stock movements","A traceable ledger of warehouse inventory changes.","/inventory/movements",Activity],
["Warehouse locations","Browse receiving, storage and quarantine locations.","/inventory/locations",MapPin],
["Transfers","Move stock between warehouses and confirm receipt.","/inventory/transfers",Truck],
["Adjustments","Record authorised inventory corrections with reasons.","/inventory/adjustments",ArrowDownUp],
["Physical stocktakes","Count stock, review variances and approve corrections.","/inventory/stocktakes",ClipboardCheck],
["Barcode labels","Register product barcodes and print label sheets.","/inventory/labels",ScanLine],
["Batch and serial tracking","Review category tracking requirements and serial identities.","/inventory/category-tracking",ShieldCheck],
["Goods receiving","Scan incoming goods against issued purchase orders.","/scan-and-receive",Warehouse]
] as const;
export default function InventoryHomePage(){return <main className="w-full space-y-5 pb-10"><div><p className="mb-2 text-sm text-muted-foreground">Operations / Inventory</p><h1 className="text-2xl font-semibold tracking-tight">Inventory</h1><p className="mt-1 text-sm text-muted-foreground">Live warehouse stock, traceability and inventory controls.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map(([title,description,href,Icon])=><Link key={href} href={href} className="group rounded-xl bg-card p-5 transition-colors hover:bg-accent/50"><div className="grid h-10 w-10 place-items-center rounded-lg bg-muted"><Icon className="h-5 w-5 text-[#0D62F1]"/></div><h2 className="mt-4 font-semibold">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></Link>)}</div></main>}
