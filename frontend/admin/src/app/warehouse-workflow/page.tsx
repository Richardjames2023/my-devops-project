"use client";

import Link from "next/link";
import {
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
    href: "/inventory/putaway",
    action: "Open putaway",
    icon: PackageCheck,
    tone: "amber",
    state: "Available",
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
    icon: "bg-[#0D62F1]/10 text-[#0D62F1]",
    number: "text-[#0D62F1]",
    line: "bg-[#0D62F1]/30",
  },
  violet: {
    icon: "bg-[#FD6800]/10 text-[#FD6800]",
    number: "text-[#FD6800]",
    line: "bg-[#FD6800]/30",
  },
  amber: {
    icon: "bg-[#0D62F1]/10 text-[#0D62F1]",
    number: "text-[#0D62F1]",
    line: "bg-[#0D62F1]/30",
  },
  emerald: {
    icon: "bg-[#FD6800]/10 text-[#FD6800]",
    number: "text-[#FD6800]",
    line: "bg-[#FD6800]/30",
  },
};

export default function WarehouseWorkflowPage() {
  return (
    <div className="warehouse-page-enter mx-auto w-full max-w-7xl space-y-6 pb-10 pt-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Warehouse size={16} />
            <span>Inventory</span>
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
        <div className="inline-flex w-fit items-center gap-2 rounded-full bg-[#FD6800]/10 px-3 py-2 text-xs font-medium text-[#FD6800]">
          <Clock3 size={14} />
          Workflow UI rollout in progress
        </div>
      </div>

      <section className="rounded-2xl bg-card/80 p-4 shadow-sm transition-colors duration-200 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">The stock journey</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Four controlled stages · from delivery to sellable inventory
            </p>
          </div>
          <Link
            href="/inventory/receipts"
            className="inline-flex items-center gap-2 text-sm font-medium text-[#0D62F1] transition-colors duration-200 hover:text-[#FD6800]"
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
                  <div className="absolute left-12 right-[-12px] top-6 hidden h-px bg-muted-foreground/15 md:block" />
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
              className="warehouse-stage-card flex min-w-0 flex-col rounded-2xl bg-card/80 p-5 shadow-sm sm:p-6"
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
                <span className="shrink-0 rounded-full bg-muted/70 px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                  {stage.state}
                </span>
              </div>

              <p className="mt-5 text-sm leading-6 text-muted-foreground">
                {stage.description}
              </p>
              <div className="mt-4 flex gap-2 rounded-xl bg-muted/70 p-3 text-xs leading-5 text-muted-foreground">
                <CheckCircle2 className="mt-0.5 shrink-0 text-[#0D62F1]" size={15} />
                <span>{stage.detail}</span>
              </div>

              <div className="mt-5 flex-1" />
              {stage.href ? (
                <Link
                  href={stage.href}
                  className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#0D62F1] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#0B55D0] hover:shadow-md active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/40 focus-visible:ring-offset-2"
                >
                  {stage.action} <ArrowRight size={16} />
                </Link>
              ) : (
                <div className="inline-flex w-fit cursor-not-allowed items-center gap-2 rounded-lg bg-muted px-4 py-2.5 text-sm font-medium text-muted-foreground">
                  {stage.action} <Clock3 size={15} />
                </div>
              )}
            </section>
          );
        })}
      </div>

      <section className="grid gap-4 rounded-2xl bg-[#0D62F1]/[0.07] p-4 sm:grid-cols-[auto_1fr] sm:items-start sm:p-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0D62F1]/10 text-[#0D62F1]">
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

      <div className="flex flex-col gap-2 bg-muted/30 px-3 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>Operational pathway overview. Live warehouse counts are not displayed on this page yet.</p>
        <Link href="/warehouses" className="inline-flex items-center gap-1 font-medium text-[#0D62F1] transition-colors duration-200 hover:text-[#FD6800]">
          Manage warehouse setup <Warehouse size={14} />
        </Link>
      </div>
    </div>
  );
}
