"use client";

import { usePathname } from "next/navigation";
import AppSidebar from "@/components/AppSidebar";
import Navbar from "@/components/Navbar";
import { SidebarProvider } from "@/components/ui/sidebar";

export default function AppFrame({
  children,
  defaultOpen,
}: {
  children: React.ReactNode;
  defaultOpen: boolean;
}) {
  const pathname = usePathname();
  const isAgentWorkspace = pathname === "/delivery-agent" || pathname.startsWith("/delivery-agent/");
  const isAuthPage = ["/login", "/forgot-password", "/reset-password", "/staff/accept-invitation"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (isAgentWorkspace || isAuthPage) return <>{children}</>;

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
