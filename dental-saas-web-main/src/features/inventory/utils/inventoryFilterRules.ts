import { InventoryExpiryFilter } from "@/features/inventory/api/inventoryApi";
import { InventoryListStatus } from "@/types";

export type InventoryTableFilters = {
  status: InventoryListStatus;
  low_stock: boolean;
  expiry: InventoryExpiryFilter | "";
};

/** Ensures alert filters and status=inactive|all are never combined (matches backend semantics). */
export function reconcileInventoryFilters(filters: InventoryTableFilters): InventoryTableFilters {
  if (filters.low_stock) {
    return { ...filters, status: "active", low_stock: true, expiry: "" };
  }
  if (filters.expiry) {
    return { ...filters, status: "active", low_stock: false, expiry: filters.expiry };
  }
  return filters;
}

export function inventoryFiltersConflict(filters: InventoryTableFilters): boolean {
  return (
    (filters.low_stock && filters.status !== "active") ||
    (Boolean(filters.expiry) && filters.status !== "active")
  );
}

/** Apply a user filter change while keeping alert filters and status mutually exclusive. */
export function patchInventoryFilters(
  current: InventoryTableFilters,
  patch: Partial<InventoryTableFilters>
): InventoryTableFilters {
  const merged = { ...current, ...patch };

  if (patch.low_stock === true) {
    return reconcileInventoryFilters({ ...merged, low_stock: true, expiry: "" });
  }

  if (patch.expiry) {
    return reconcileInventoryFilters({
      ...merged,
      expiry: patch.expiry,
      low_stock: false,
    });
  }

  if (patch.status === "inactive" || patch.status === "all") {
    return { ...merged, status: patch.status, low_stock: false, expiry: "" };
  }

  if (patch.low_stock === false) {
    return { ...merged, low_stock: false };
  }

  if (patch.expiry === "") {
    return { ...merged, expiry: "" };
  }

  return reconcileInventoryFilters(merged);
}
