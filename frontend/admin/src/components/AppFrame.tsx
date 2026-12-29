"use client";

import { useEffect } from "react";

import { usePathname, useRouter } from "next/navigation";
import AppSidebar from "@/components/AppSidebar";
import Navbar from "@/components/Navbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { StaffSessionProvider, useStaffSession } from "@/lib/staff-session";
import { DeliveryAgentSessionProvider, useDeliveryAgentSession } from "@/lib/delivery-agent-session";

const staffRoutePermissions: Array<{ prefix: string; permission: string }> = [
  { prefix: "/scan-and-receive", permission: "inventory.receive" },
  { prefix: "/orders-and-picking", permission: "orders.read" },
  { prefix: "/warehouse-fulfillment", permission: "fulfillment.read" },
  { prefix: "/dispatch-delivery", permission: "deliveries.read" },
  { prefix: "/agent-vehicles", permission: "deliveries.manage" },
  { prefix: "/point-of-sale", permission: "orders.create" },
  { prefix: "/warehouses", permission: "inventory.read" },
  { prefix: "/inventory/operations", permission: "inventory.read" },
  { prefix: "/warehouse-workflow", permission: "inventory.read" },
  { prefix: "/inventory/low-stock", permission: "inventory.read" },
  { prefix: "/inventory/locations", permission: "inventory.read" },
  { prefix: "/inventory/adjustments", permission: "inventory.manage" },
  { prefix: "/inventory/transfers", permission: "inventory.manage" },
  { prefix: "/inventory/stocktakes", permission: "inventory.manage" },
  { prefix: "/inventory/movements", permission: "inventory.read" },
  { prefix: "/inventory/receipts", permission: "inventory.read" },
  { prefix: "/inventory/quarantine", permission: "inventory.manage" },
  { prefix: "/inventory/inspection", permission: "inventory.inspect" },
  { prefix: "/inventory/putaway", permission: "inventory.putaway" },
  { prefix: "/inventory/labels", permission: "inventory.read" },
  { prefix: "/purchasing", permission: "purchasing.manage" },
  { prefix: "/products", permission: "products.read" },
  { prefix: "/categories", permission: "categories.read" },
  { prefix: "/archive", permission: "products.read" },
  { prefix: "/catalogue", permission: "products.read" },
  { prefix: "/promotions", permission: "promotions.manage" },
  { prefix: "/pricing/bulk-prices", permission: "products.manage" },
  { prefix: "/shipping/readiness", permission: "fulfillment.read" },
  { prefix: "/shipping/courier-categories", permission: "deliveries.manage" },
  { prefix: "/shipping/boxes", permission: "fulfillment.manage" },
  { prefix: "/shipping/delivery-zones", permission: "delivery_zones.manage" },
  { prefix: "/inbox", permission: "chat.read" },
  { prefix: "/customers", permission: "users.read" },
  { prefix: "/reports", permission: "reports.read" },
  { prefix: "/payments", permission: "payments.read" },
  { prefix: "/activity", permission: "audit_logs.read" },
  { prefix: "/users", permission: "staff.read" },
  { prefix: "/staff-management", permission: "staff.read" },
  { prefix: "/settings/sample-data", permission: "settings.manage" },
  { prefix: "/settings", permission: "settings.read" },
];

function getRequiredStaffPermission(pathname: string): string | null {
  return staffRoutePermissions.find(({ prefix }) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`),
  )?.permission ?? null;
}

function AppFrameContent({ children, defaultOpen }: { children: React.ReactNode; defaultOpen: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, staff } = useStaffSession();
  const requiredPermission = getRequiredStaffPermission(pathname);
  const isBusinessOwner = staff?.roles?.some((role) => role.name === "BUSINESS_OWNER") ?? false;
  const hasRouteAccess = !requiredPermission || isBusinessOwner || (staff?.permissions ?? []).includes(requiredPermission);
  const isAuthPage = ["/login", "/forgot-password", "/reset-password", "/staff/accept-invitation"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  useEffect(() => {
    if (ready && staff && !isAuthPage && !hasRouteAccess) router.replace("/");
  }, [ready, staff, isAuthPage, hasRouteAccess, router]);

  if (isAuthPage) return <>{children}</>;
  if (!ready || !staff) return <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Restoring secure staff session…</main>;
  if (!hasRouteAccess) return <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">You do not have permission to access this page.</main>;

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar />
      <main className="min-w-0 w-0 flex-1">
        <Navbar />
        <div className="min-w-0 w-full px-4">{children}</div>
      </main>
    </SidebarProvider>
  );
}

function DeliveryAgentFrameContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, account } = useDeliveryAgentSession();
  const publicPage = pathname === "/delivery-agent/login" || pathname === "/delivery-agent/accept-invitation";
  useEffect(() => {
    if (!ready) return;
    if (!account && !publicPage) router.replace("/delivery-agent/login");
    if (account && pathname === "/delivery-agent/login") router.replace("/delivery-agent");
  }, [ready, account, publicPage, pathname, router]);
  if (publicPage) return <>{children}</>;
  if (!ready || !account) return <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Restoring secure delivery partner session…</main>;
  return <>{children}</>;
}

export default function AppFrame(props: { children: React.ReactNode; defaultOpen: boolean }) {
  const pathname = usePathname();
  const isDeliveryAgentArea = pathname === "/delivery-agent" || pathname.startsWith("/delivery-agent/");
  if (isDeliveryAgentArea) {
    return <DeliveryAgentSessionProvider><DeliveryAgentFrameContent>{props.children}</DeliveryAgentFrameContent></DeliveryAgentSessionProvider>;
  }
  return <StaffSessionProvider><AppFrameContent {...props} /></StaffSessionProvider>;
}
