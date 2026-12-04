"use client";

import {
  Activity,
  ArrowDownUp,
  ArrowLeftRight,
  ArrowUpDown,
  BadgePercent,
  Boxes,
  ChartNoAxesCombined,
  ClipboardList,
  FileDown,
  FileUp,
  Image as ImageIcon,
  LayoutDashboard,
  MapPin,
  Package,
  PackageCheck,
  PackagePlus,
  PackageSearch,
  PanelsTopLeft,
  Percent,
  ScanLine,
  Settings,
  ShoppingCart,
  Store,
  Tags,
  Truck,
  User,
  Users,
  Warehouse,
  Wrench,
  History,
  SlidersHorizontal,
  Shapes,
  RotateCcw,
  Handshake,
  Boxes as BoxesIcon,
  Barcode,
  ChevronUp,
  User2,
  CreditCard,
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

const navigationGroups = [
  {
    title: "Operations",
    items: [
      { title: "Overview", url: "/", icon: LayoutDashboard },
      { title: "Scan and receive", url: "/scan-and-receive", icon: ScanLine },
      { title: "Orders and picking", url: "/orders-and-picking", icon: ClipboardList },
      { title: "Point of sale", url: "/point-of-sale", icon: Store },
    ],
  },
  {
    title: "Inventory",
    items: [
      { title: "Low stock", url: "/inventory/low-stock", icon: PackageSearch },
      { title: "Locations", url: "/inventory/locations", icon: MapPin },
      { title: "Adjust and write off", url: "/inventory/adjustments", icon: Wrench },
      { title: "Transfers", url: "/inventory/transfers", icon: ArrowLeftRight },
      { title: "Stock Tick", url: "/inventory/stock-take", icon: ClipboardList },
      { title: "Movement history", url: "/inventory/movements", icon: History },
      { title: "Labels", url: "/inventory/labels", icon: Barcode },
    ],
  },
  {
    title: "Purchasing",
    items: [
      { title: "Purchase orders", url: "/purchasing/orders", icon: PackagePlus },
      { title: "Suppliers", url: "/purchasing/suppliers", icon: Handshake },
    ],
  },
  {
    title: "Catalogue",
    items: [
      { title: "Products and stock", url: "/products", icon: Package },
      { title: "Categories", url: "/categories", icon: PanelsTopLeft },
      { title: "Option groups", url: "/catalogue/option-groups", icon: Shapes },
      { title: "Filters", url: "/catalogue/filters", icon: SlidersHorizontal },
      { title: "Images", url: "/catalogue/images", icon: ImageIcon },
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
    ],
  },
  {
    title: "Customers",
    items: [
      { title: "Customers", url: "/customers", icon: Users },
      { title: "Cancellations and returns", url: "/customers/cancellations-returns", icon: RotateCcw },
      { title: "Wholesale enquiries", url: "/customers/wholesale-enquiries", icon: Handshake },
    ],
  },
  {
    title: "Business",
    items: [
      { title: "Reports", url: "/reports", icon: ChartNoAxesCombined },
      { title: "Payments", url: "/payments", icon: CreditCard },
      { title: "Import CSV", url: "/business/import", icon: FileUp },
      { title: "Export CSV", url: "/business/export", icon: FileDown },
      { title: "Activity history", url: "/activity", icon: Activity },
    ],
  },
  {
    title: "Settings",
    items: [
      { title: "Users and roles", url: "/users", icon: User },
      { title: "Warehouses", url: "/warehouses", icon: Warehouse },
      { title: "Sample data", url: "/settings/sample-data", icon: ArrowDownUp },
    ],
  },
];

const AppSidebar = () => {
  const pathname = usePathname();

  const isItemActive = (url: string) =>
    url === "/"
      ? pathname === "/"
      : pathname === url || pathname.startsWith(`${url}/`);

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
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      asChild
                      isActive={isItemActive(item.url)}
                      tooltip={item.title}
                    >
                      <Link href={item.url}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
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
