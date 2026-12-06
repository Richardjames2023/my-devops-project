export type ArchivedCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
  archivedAt: string;
};

export const CATEGORY_STORAGE_KEY = "clickclickbuy-category-preview-v1";
export const CATEGORY_ARCHIVE_STORAGE_KEY = "clickclickbuy-category-archive-v1";

export function readStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStored<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Keep the current page usable when browser storage is unavailable.
  }
}
