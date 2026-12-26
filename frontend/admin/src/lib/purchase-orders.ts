export type PurchaseOrderStatus = "DRAFT" | "OPEN" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
export type PurchaseOrder = {
  id: string;
  supplier: string;
  supplierInitials: string;
  reference: string;
  status: PurchaseOrderStatus;
  createdAt: string;
  expectedAt: string;
  location: string;
  itemSummary: string;
  lineCount: number;
  orderedUnits: number;
  receivedUnits: number;
  total: number;
};

export const INITIAL_ORDERS: PurchaseOrder[] = [
  { id: "po-1048", supplier: "TechSource Distributors", supplierInitials: "TS", reference: "PO-2026-1048", status: "PARTIALLY_RECEIVED", createdAt: "02 Dec 2026", expectedAt: "05 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Headphones, chargers and USB-C cables", lineCount: 3, orderedUnits: 200, receivedUnits: 12, total: 2_486_000 },
  { id: "po-1052", supplier: "Nova Mobile Supplies", supplierInitials: "NM", reference: "PO-2026-1052", status: "OPEN", createdAt: "03 Dec 2026", expectedAt: "08 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Bluetooth speakers and power banks", lineCount: 2, orderedUnits: 60, receivedUnits: 0, total: 1_955_500 },
  { id: "po-1046", supplier: "GadgetHub Wholesale", supplierInitials: "GH", reference: "PO-2026-1046", status: "RECEIVED", createdAt: "28 Nov 2026", expectedAt: "03 Dec 2026", location: "Abuja Distribution Centre", itemSummary: "Phone cases and screen protectors", lineCount: 4, orderedUnits: 84, receivedUnits: 84, total: 684_000 },
  { id: "po-1043", supplier: "PrimeTech Imports", supplierInitials: "PI", reference: "PO-2026-1043", status: "RECEIVED", createdAt: "26 Nov 2026", expectedAt: "02 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Wireless keyboards and mice", lineCount: 2, orderedUnits: 32, receivedUnits: 32, total: 1_120_000 },
  { id: "po-1041", supplier: "Digital Depot", supplierInitials: "DD", reference: "PO-2026-1041", status: "DRAFT", createdAt: "04 Dec 2026", expectedAt: "12 Dec 2026", location: "Lagos Main Warehouse", itemSummary: "Bluetooth audio accessories", lineCount: 3, orderedUnits: 75, receivedUnits: 0, total: 945_000 },
  { id: "po-1039", supplier: "Nova Mobile Supplies", supplierInitials: "NM", reference: "PO-2026-1039", status: "PARTIALLY_RECEIVED", createdAt: "24 Nov 2026", expectedAt: "01 Dec 2026", location: "Abuja Distribution Centre", itemSummary: "Power banks and charging accessories", lineCount: 3, orderedUnits: 120, receivedUnits: 48, total: 2_760_000 },
];

