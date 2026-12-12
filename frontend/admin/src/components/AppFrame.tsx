"use client";

import { usePathname } from "next/navigation";
import AppSidebar from "@/components/AppSidebar";
import Navbar from "@/components/Navbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { StaffSessionProvider, useStaffSession } from "@/lib/staff-session";

function AppFrameContent({ children, defaultOpen }: { children: React.ReactNode; defaultOpen: boolean }) {
  const pathname = usePathname();
  const { ready, staff } = useStaffSession();
  const isAgentWorkspace = pathname === "/delivery-agent" || pathname.startsWith("/delivery-agent/");
  const isAuthPage = ["/login", "/forgot-password", "/reset-password", "/staff/accept-invitation"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (isAgentWorkspace) return <>{children}</>;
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

export default function AppFrame(props: { children: React.ReactNode; defaultOpen: boolean }) {
  return <StaffSessionProvider><AppFrameContent {...props} /></StaffSessionProvider>;
}
