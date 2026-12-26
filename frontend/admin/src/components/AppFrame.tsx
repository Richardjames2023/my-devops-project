"use client";

import { useEffect } from "react";

import { usePathname } from "next/navigation";
import AppSidebar from "@/components/AppSidebar";
import Navbar from "@/components/Navbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { StaffSessionProvider, useStaffSession } from "@/lib/staff-session";
import { DeliveryAgentSessionProvider, useDeliveryAgentSession } from "@/lib/delivery-agent-session";
import { useRouter } from "next/navigation";

function AppFrameContent({ children, defaultOpen }: { children: React.ReactNode; defaultOpen: boolean }) {
  const pathname = usePathname();
  const { ready, staff } = useStaffSession();
  const isAuthPage = ["/login", "/forgot-password", "/reset-password", "/staff/accept-invitation"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (isAuthPage) return <>{children}</>;
  if (!ready || !staff) return <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Restoring secure staff session…</main>;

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
