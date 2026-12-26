"use client";

import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Archive,
  ArrowDownUp,
  ArrowLeftRight,
  BadgePercent,
  Boxes,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  ClipboardCheck,
  CreditCard,
  FileDown,
  FileUp,
  Handshake,
  History,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  MapPin,
  Package,
  PackageCheck,
  PackagePlus,
  PackageSearch,
  PanelsTopLeft,
  Percent,
  Plus,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Shapes,
  Store,
  Truck,
  User,
  UserPlus,
  Users,
  User2,
  Warehouse,
  Wrench,
  Barcode,
  ChevronUp,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "./ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Sheet, SheetTrigger } from "./ui/sheet";
import AddOrder from "./AddOrder";
import AddUser from "./AddUser";
import AddProduct from "./AddProduct";
import AddCategory from "./AddCategory";

type NavigationItem = {
  title: string;
  url?: string;
  action?: "add-product" | "add-category" | "add-user" | "add-order";
  icon: LucideIcon;
};

const navigationGroups: { title: string; items: NavigationItem[] }[] = [
  {
    title: "Operations",
    items: [
      { title: "Overview", url: "/", icon: LayoutDashboard },
      { title: "Calendar", url: "#", icon: CalendarDays },
      { title: "Scan and receive", url: "/scan-and-receive", icon: ScanLine },
      { title: "Orders and picking", url: "/orders-and-picking", icon: ClipboardList },
      { title: "Warehouse fulfilment", url: "/warehouse-fulfillment", icon: PackageCheck },
      { title: "Dispatch & delivery", url: "/dispatch-delivery", icon: Truck },
      { title: "Vehicle verification", url: "/agent-vehicles", icon: ShieldCheck },
      { title: "Point of sale", url: "/point-of-sale", icon: Store },
      { title: "Add Order", action: "add-order", icon: Plus },
    ],
  },
  {
    title: "Inventory",
    items: [
      { title: "Warehouses", url: "/warehouses", icon: Warehouse },
      { title: "Inventory operations", url: "/inventory/operations", icon: Activity },
      { title: "Warehouse workflow", url: "/warehouse-workflow", icon: Warehouse },
      { title: "Low stock", url: "/inventory/low-stock", icon: PackageSearch },
      { title: "Locations", url: "/inventory/locations", icon: MapPin },
      { title: "Adjust and write off", url: "/inventory/adjustments", icon: Wrench },
      { title: "Transfers", url: "/inventory/transfers", icon: ArrowLeftRight },
      { title: "Stocktakes", url: "/inventory/stocktakes", icon: ClipboardCheck },
      { title: "Movement history", url: "/inventory/movements", icon: History },
      { title: "Goods receipt history", url: "/inventory/receipts", icon: ClipboardList },
      { title: "Quarantine disposition", url: "/inventory/quarantine", icon: ShieldCheck },
      { title: "Goods inspection", url: "/inventory/inspection", icon: ClipboardCheck },
      { title: "Putaway", url: "/inventory/putaway", icon: PackageCheck },
      { title: "Labels", url: "/inventory/labels", icon: Barcode },
    ],
  },
  {
    title: "Purchasing",
    items: [
      { title: "Purchase orders", url: "/purchasing/orders", icon: PackagePlus },
      { title: "Suppliers", url: "/purchasing/suppliers", icon: Handshake },
      { title: "Supplier invoices", url: "/purchasing/invoices", icon: FileDown },
    ],
  },
  {
    title: "Catalogue",
    items: [
      { title: "Search", url: "#", icon: Search },
      { title: "Products", url: "/products", icon: Package },
      { title: "Categories", url: "/categories", icon: PanelsTopLeft },
      { title: "Archive", url: "/archive", icon: Archive },
      { title: "Options & variants", url: "/catalogue/options-variants", icon: Shapes },
      
      { title: "Media library", url: "/catalogue/images", icon: ImageIcon },
    ],
  },
  {
    title: "Pricing",
    items: [
      { title: "Promotions", url: "/promotions", icon: BadgePercent },
      { title: "Bulk prices", url: "/pricing/bulk-prices", icon: Percent },
    ],
  },
  {
    title: "Shipping",
    items: [
      { title: "Shipping readiness", url: "/shipping/readiness", icon: PackageCheck },
      { title: "Courier categories", url: "/shipping/courier-categories", icon: Truck },
      { title: "Boxes", url: "/shipping/boxes", icon: Boxes },
      { title: "Delivery zones", url: "/shipping/delivery-zones", icon: MapPin },
    ],
  },
  {
    title: "Customers",
    items: [
      { title: "Inbox", url: "/inbox", icon: Inbox },
      { title: "Customers", url: "/customers", icon: Users },
      { title: "Cancellations and returns", url: "/customers/cancellations-returns", icon: RotateCcw },
      { title: "Wholesale enquiries", url: "/customers/wholesale-enquiries", icon: Handshake },
    ],
  },
  {
    title: "Business",
    items: [
      { title: "Reports", url: "/reports", icon: ChartNoAxesCombined },
      { title: "Payments and transactions", url: "/payments", icon: CreditCard },
      { title: "Import CSV", url: "/business/import", icon: FileUp },
      { title: "Export CSV", url: "/business/export", icon: FileDown },
      { title: "Activity history", url: "/activity", icon: Activity },
    ],
  },
  {
    title: "Settings",
    items: [
      { title: "Settings", url: "#", icon: Settings },
      { title: "Users and roles", url: "/users", icon: User },
      { title: "Staff invitations", url: "/staff-management/invitations", icon: UserPlus },
      { title: "Add User", action: "add-user", icon: UserPlus },
      { title: "Sample data", url: "/settings/sample-data", icon: ArrowDownUp },
    ],
  },
];

const AppSidebar = () => {
  const pathname = usePathname();

  const isItemActive = (url: string) =>
    url !== "#" &&
    (url === "/"
      ? pathname === "/"
      : pathname === url || pathname.startsWith(`${url}/`));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="py-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="ClickClickBuy">
              <Link href="/">
                <Image src="/logo-primary.svg" alt="ClickClickBuy" width={24} height={24} />
                <span>ClickClickBuy</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarSeparator />

      <SidebarContent>
        {navigationGroups.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    {item.action === "add-product" ? (
                      <Sheet>
                        <SheetTrigger asChild>
                          <SidebarMenuButton tooltip={item.title}>
                            <item.icon />
                            <span>{item.title}</span>
                          </SidebarMenuButton>
                        </SheetTrigger>
                        <AddProduct />
                      </Sheet>
                    ) : item.action === "add-category" ? (
                      <Sheet>
                        <SheetTrigger asChild>
                          <SidebarMenuButton tooltip={item.title}>
                            <item.icon />
                            <span>{item.title}</span>
                          </SidebarMenuButton>
                        </SheetTrigger>
                        <AddCategory />
                      </Sheet>
                    ) : item.action === "add-user" ? (
                      <Sheet>
                        <SheetTrigger asChild>
                          <SidebarMenuButton tooltip={item.title}>
                            <item.icon />
                            <span>{item.title}</span>
                          </SidebarMenuButton>
                        </SheetTrigger>
                        <AddUser />
                      </Sheet>
                    ) : item.action === "add-order" ? (
                      <Sheet>
                        <SheetTrigger asChild>
                          <SidebarMenuButton tooltip={item.title}>
                            <item.icon />
                            <span>{item.title}</span>
                          </SidebarMenuButton>
                        </SheetTrigger>
                        <AddOrder />
                      </Sheet>
                    ) : (
                      <SidebarMenuButton
                        asChild
                        isActive={item.url ? isItemActive(item.url) : false}
                        tooltip={item.title}
                      >
                        <Link href={item.url ?? "#"}>
                          <item.icon />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    )}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton>
                  <User2 />
                  <span>Richard James</span>
                  <ChevronUp className="ml-auto" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem>Account</DropdownMenuItem>
                <DropdownMenuItem>Settings</DropdownMenuItem>
                <DropdownMenuItem>Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};

export default AppSidebar;
