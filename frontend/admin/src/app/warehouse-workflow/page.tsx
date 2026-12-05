"use client";

import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Package,
  PackageCheck,
  ScanLine,
  ShieldAlert,
  Warehouse,
} from "lucide-react";

const stages = [
  {
    number: "01",
    title: "Goods receiving",
    subtitle: "Record what arrived",
    description:
      "Select the purchase order, scan or enter product barcodes, record delivered quantities, and separate damaged units.",
    detail: "Accepted goods enter the receiving area. Damaged goods are quarantined.",
    href: "/scan-and-receive",
    action: "Open receiving",
    icon: ScanLine,
    tone: "blue",
    state: "Available",
  },
  {
    number: "02",
    title: "Goods inspection",
    subtitle: "Check quality and condition",
    description:
      "Inspect staged goods in batches. Record inspected, accepted and rejected quantities, with a reason for every rejection.",
    detail: "Inspection can be completed in multiple passes; uninspected units remain in staging.",
    href: "/inventory/inspection",
    action: "Open inspections",
    icon: ClipboardCheck,
    tone: "violet",
    state: "Available",
  },
  {
    number: "03",
    title: "Putaway",
    subtitle: "Move approved goods into storage",
    description:
      "Choose an active storage location and move eligible quantities from the receiving area. Partial putaway is supported.",
    detail: "Only completed putaway movements increase sellable inventory.",
    href: null,
    action: "Putaway workspace",
    icon: PackageCheck,
    tone: "amber",
    state: "Workspace pending",
  },
  {
    number: "04",
    title: "Available inventory",
    subtitle: "Ready for store operations",
    description:
      "Approved and put-away quantities become part of the sellable inventory used by normal stock and checkout operations.",
    detail: "Quarantined or staged units are not available for customer orders.",
    href: "/products",
    action: "View products and stock",
    icon: Package,
    tone: "emerald",
    state: "Inventory view",
  },
] as const;

const toneStyles = {
  blue: {
    icon: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    number: "text-blue-600 dark:text-blue-400",
    line: "bg-blue-500/30",
  },
  violet: {
    icon: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    number: "text-violet-600 dark:text-violet-400",
    line: "bg-violet-500/30",
  },
  amber: {
    icon: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    number: "text-amber-600 dark:text-amber-400",
    line: "bg-amber-500/30",
  },
  emerald: {
    icon: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    number: "text-emerald-600 dark:text-emerald-400",
    line: "bg-emerald-500/30",
  },
};

export default function WarehouseWorkflowPage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10 pt-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Warehouse size={16} />
            <span>Operations</span>
            <span>/</span>
            <span className="text-foreground">Warehouse workflow</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Warehouse workflow
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Follow every delivery from arrival to shelf-ready stock. Each stage
            has a clear hand-off, so received goods are checked and put away
            before they become available to sell.
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
          <Clock3 size={14} />
          Workflow UI rollout in progress
        </div>
      </div>

      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">The stock journey</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Four controlled stages · from delivery to sellable inventory
            </p>
          </div>
          <Link
            href="/inventory/receipts"
            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
          >
            View receipt history <ArrowUpRight size={15} />
          </Link>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-4">
          {stages.map((stage, index) => {
            const Icon = stage.icon;
            const tone = toneStyles[stage.tone];
            return (
              <div key={stage.number} className="relative min-w-0">
                {index < stages.length - 1 && (
                  <div className="absolute left-12 right-[-12px] top-6 hidden h-px bg-border md:block" />
                )}
                <div className="relative flex items-center gap-3 md:flex-col md:items-start">
                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}>
                    <Icon size={21} />
                  </div>
                  <div className="min-w-0">
                    <p className={`text-[11px] font-semibold tracking-wider ${tone.number}`}>
                      STAGE {stage.number}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold">{stage.title}</p>
                  </div>
                  {index < stages.length - 1 && (
                    <ArrowRight className="ml-auto text-muted-foreground md:hidden" size={17} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {stages.map((stage) => {
          const Icon = stage.icon;
          const tone = toneStyles[stage.tone];
          return (
            <section
              key={stage.number}
              className="flex min-w-0 flex-col rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}>
                    <Icon size={20} />
                  </div>
                  <div className="min-w-0">
                    <p className={`text-[11px] font-semibold tracking-wider ${tone.number}`}>
                      STAGE {stage.number}
                    </p>
                    <h2 className="text-base font-semibold">{stage.title}</h2>
                    <p className="text-xs text-muted-foreground">{stage.subtitle}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                  {stage.state}
                </span>
              </div>

              <p className="mt-5 text-sm leading-6 text-muted-foreground">
                {stage.description}
              </p>
              <div className="mt-4 flex gap-2 rounded-xl bg-muted/60 p-3 text-xs leading-5 text-muted-foreground">
                <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" size={15} />
                <span>{stage.detail}</span>
              </div>

              <div className="mt-5 flex-1" />
              {stage.href ? (
                <Link
                  href={stage.href}
                  className="inline-flex w-fit items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  {stage.action} <ArrowRight size={16} />
                </Link>
              ) : (
                <div className="inline-flex w-fit cursor-not-allowed items-center gap-2 rounded-lg border bg-muted px-4 py-2.5 text-sm font-medium text-muted-foreground">
                  {stage.action} <Clock3 size={15} />
                </div>
              )}
            </section>
          );
        })}
      </div>

      <section className="grid gap-4 rounded-2xl border border-blue-500/20 bg-blue-500/[0.035] p-4 sm:grid-cols-[auto_1fr] sm:items-start sm:p-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
          <ShieldAlert size={20} />
        </div>
        <div>
          <h2 className="text-sm font-semibold">Important inventory control</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Receiving does not make stock sellable. Accepted units stay in the
            receiving area until inspection and putaway are completed. Rejected
            or damaged units remain quarantined and are excluded from available
            inventory.
          </p>
        </div>
      </section>

      <div className="flex flex-col gap-2 border-t pt-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>Operational pathway overview. Live warehouse counts are not displayed on this page yet.</p>
        <Link href="/warehouses" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
          Manage warehouse setup <ArrowDownToLine size={14} />
        </Link>
      </div>
    </div>
  );
}
