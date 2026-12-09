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

  if (isAgentWorkspace) return <>{children}</>;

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
