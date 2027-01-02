"use client";

import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Archive,
  ArrowDownUp,
  ArrowLeftRight,
  BadgePercent,
  Boxes,
  ChartNoAxesCombined,
  ClipboardList,
  ClipboardCheck,
  CreditCard,
  FileDown,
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
import { useStaffSession } from "@/lib/staff-session";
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
  permission?: string;
  icon: LucideIcon;
};

const navigationGroups: { title: string; items: NavigationItem[] }[] = [
  {
    title: "Operations",
    items: [
      { title: "Overview", url: "/", icon: LayoutDashboard },
      
      { title: "Scan and receive", url: "/scan-and-receive", permission: "inventory.receive", icon: ScanLine },
      { title: "Orders and picking", url: "/orders-and-picking", permission: "orders.read", icon: ClipboardList },
      { title: "Warehouse fulfilment", url: "/warehouse-fulfillment", permission: "fulfillment.read", icon: PackageCheck },
      { title: "Dispatch & delivery", url: "/dispatch-delivery", permission: "deliveries.read", icon: Truck },
      { title: "Vehicle verification", url: "/agent-vehicles", permission: "deliveries.manage", icon: ShieldCheck },
      { title: "Point of sale", url: "/point-of-sale", permission: "orders.create", icon: Store },
      { title: "Add Order", action: "add-order", permission: "orders.create", icon: Plus },
    ],
  },
  {
    title: "Inventory",
    items: [
      { title: "Warehouses", url: "/warehouses", permission: "inventory.read", icon: Warehouse },
      { title: "Inventory operations", url: "/inventory/operations", permission: "inventory.read", icon: Activity },
      { title: "Warehouse workflow", url: "/warehouse-workflow", permission: "inventory.read", icon: Warehouse },
      { title: "Low stock", url: "/inventory/low-stock", permission: "inventory.read", icon: PackageSearch },
      { title: "Locations", url: "/inventory/locations", permission: "inventory.read", icon: MapPin },
      { title: "Adjust and write off", url: "/inventory/adjustments", permission: "inventory.manage", icon: Wrench },
      { title: "Transfers", url: "/inventory/transfers", permission: "inventory.manage", icon: ArrowLeftRight },
      { title: "Stocktakes", url: "/inventory/stocktakes", permission: "inventory.manage", icon: ClipboardCheck },
      { title: "Movement history", url: "/inventory/movements", permission: "inventory.read", icon: History },
      { title: "Goods receipt history", url: "/inventory/receipts", permission: "inventory.read", icon: ClipboardList },
      { title: "Quarantine disposition", url: "/inventory/quarantine", permission: "inventory.manage", icon: ShieldCheck },
      { title: "Goods inspection", url: "/inventory/inspection", permission: "inventory.inspect", icon: ClipboardCheck },
      { title: "Putaway", url: "/inventory/putaway", permission: "inventory.putaway", icon: PackageCheck },
      { title: "Labels", url: "/inventory/labels", permission: "inventory.read", icon: Barcode },
    ],
  },
  {
    title: "Purchasing",
    items: [
      { title: "Purchase orders", url: "/purchasing/orders", permission: "purchasing.manage", icon: PackagePlus },
      { title: "Suppliers", url: "/purchasing/suppliers", permission: "purchasing.manage", icon: Handshake },
      { title: "Supplier invoices", url: "/purchasing/invoices", permission: "purchasing.manage", icon: FileDown },
    ],
  },
  {
    title: "Catalogue",
    items: [
      
      { title: "Products", url: "/products", permission: "products.read", icon: Package },
      { title: "Categories", url: "/categories", permission: "categories.read", icon: PanelsTopLeft },
      { title: "Archive", url: "/archive", permission: "products.read", icon: Archive },
      { title: "Options & variants", url: "/catalogue/options-variants", permission: "products.read", icon: Shapes },
      
      { title: "Media library", url: "/catalogue/images", permission: "products.read", icon: ImageIcon },
    ],
  },
  {
    title: "Pricing",
    items: [
      { title: "Promotions", url: "/promotions", permission: "promotions.manage", icon: BadgePercent },
      { title: "Storefront banners", url: "/promotion-banners", permission: "promotions.manage", icon: ImageIcon },
      { title: "Bulk prices", url: "/pricing/bulk-prices", permission: "products.manage", icon: Percent },
    ],
  },
  {
    title: "Shipping",
    items: [
      { title: "Shipping readiness", url: "/shipping/readiness", permission: "fulfillment.read", icon: PackageCheck },
      { title: "Courier categories", url: "/shipping/courier-categories", permission: "deliveries.manage", icon: Truck },
      { title: "Boxes", url: "/shipping/boxes", permission: "fulfillment.manage", icon: Boxes },
      { title: "Delivery zones", url: "/shipping/delivery-zones", permission: "delivery_zones.manage", icon: MapPin },
    ],
  },
  {
    title: "Customers",
    items: [
      { title: "Inbox", url: "/inbox", permission: "chat.read", icon: Inbox },
      { title: "Customers", url: "/customers", permission: "users.read", icon: Users },
      { title: "Cancellations and returns", url: "/customers/cancellations-returns", permission: "returns.read", icon: RotateCcw },
      { title: "Wholesale enquiries", url: "/customers/wholesale-enquiries", permission: "users.read", icon: Handshake },
    ],
  },
  {
    title: "Business",
    items: [
      { title: "Reports", url: "/reports", permission: "reports.read", icon: ChartNoAxesCombined },
      { title: "Payments and transactions", url: "/payments", permission: "payments.read", icon: CreditCard },
      
      
      { title: "Activity history", url: "/activity", permission: "audit_logs.read", icon: Activity },
    ],
  },
  {
    title: "Settings",
    items: [
      
      { title: "Users and roles", url: "/users", permission: "staff.read", icon: User },
      { title: "Staff invitations", url: "/staff-management/invitations", permission: "staff.read", icon: UserPlus },
      { title: "Add User", action: "add-user", permission: "users.manage", icon: UserPlus },
      { title: "Sample data", url: "/settings/sample-data", permission: "settings.manage", icon: ArrowDownUp },
    ],
  },
];

const AppSidebar = () => {
  const pathname = usePathname();
  const { staff } = useStaffSession();
  const permissions = new Set(staff?.permissions ?? []);
  const isBusinessOwner = staff?.roles?.some((role) => role.name === "BUSINESS_OWNER") ?? false;
  const visibleNavigationGroups = navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        item.title === "Overview" ||
        (item.permission !== undefined &&
          (isBusinessOwner || permissions.has(item.permission)))
      ),
    }))
    .filter((group) => group.items.length > 0);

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
        {visibleNavigationGroups.map((group) => (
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
