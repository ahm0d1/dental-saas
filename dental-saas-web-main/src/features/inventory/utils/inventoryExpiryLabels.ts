import { InventoryItem } from "@/types";

export type ExpiryBadgeKind = "expired" | "soon" | "none";

export function expiryBadgeKind(item: Pick<InventoryItem, "expiry_date" | "is_expired" | "is_expiring_soon">): ExpiryBadgeKind {
  if (!item.expiry_date) return "none";
  if (item.is_expired) return "expired";
  if (item.is_expiring_soon) return "soon";
  return "none";
}

/** i18n key suffix for badge label; pass to t(`inventory.expiryBadge.${key}`). */
export function expiryBadgeLabelKey(item: Pick<InventoryItem, "expiry_date" | "is_expired" | "is_expiring_soon" | "days_to_expiry">): string | null {
  const kind = expiryBadgeKind(item);
  if (kind === "expired") return "expired";
  if (kind === "soon" && item.days_to_expiry !== null) {
    return item.days_to_expiry === 0 ? "today" : "inDays";
  }
  return null;
}
