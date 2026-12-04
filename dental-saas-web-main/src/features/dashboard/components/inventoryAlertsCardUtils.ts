import { InventoryItem } from "@/types";

export const INVENTORY_ALERTS_PREVIEW_LIMIT = 3;

export function getInventoryAlertsTotalCount(
  lowStockItems: InventoryItem[],
  expiryAlertItems: InventoryItem[]
): number {
  return lowStockItems.length + expiryAlertItems.length;
}

export function shouldShowInventoryAlertsCard(
  canViewInventoryAlerts: boolean,
  isLoading: boolean,
  lowStockItems: InventoryItem[],
  expiryAlertItems: InventoryItem[]
): boolean {
  if (!canViewInventoryAlerts) return false;
  if (isLoading) return true;
  return lowStockItems.length > 0 || expiryAlertItems.length > 0;
}

export function inventoryAlertsUsesDualColumns(
  lowStockCount: number,
  expiryCount: number
): boolean {
  return lowStockCount > 0 && expiryCount > 0;
}

export function inventoryAlertsOverflowCount(total: number, limit = INVENTORY_ALERTS_PREVIEW_LIMIT): number {
  return Math.max(0, total - limit);
}
