import { describe, expect, it } from "vitest";
import {
  inventoryFiltersConflict,
  patchInventoryFilters,
  reconcileInventoryFilters,
} from "./inventoryFilterRules";

describe("inventoryFilterRules", () => {
  it("forces status active when low_stock is on", () => {
    expect(
      reconcileInventoryFilters({ status: "inactive", low_stock: true, expiry: "" })
    ).toEqual({ status: "active", low_stock: true, expiry: "" });
  });

  it("forces status active and clears low_stock when expiry is on", () => {
    expect(
      reconcileInventoryFilters({ status: "all", low_stock: false, expiry: "alert" })
    ).toEqual({ status: "active", low_stock: false, expiry: "alert" });
  });

  it("detects conflicting status with alert filters", () => {
    expect(inventoryFiltersConflict({ status: "all", low_stock: true, expiry: "" })).toBe(true);
    expect(inventoryFiltersConflict({ status: "all", low_stock: false, expiry: "alert" })).toBe(
      true
    );
    expect(inventoryFiltersConflict({ status: "active", low_stock: true, expiry: "" })).toBe(false);
  });

  it("selecting low_stock clears expiry", () => {
    expect(
      patchInventoryFilters({ status: "active", low_stock: false, expiry: "alert" }, { low_stock: true })
    ).toEqual({ status: "active", low_stock: true, expiry: "" });
  });

  it("selecting expiry clears low_stock", () => {
    expect(
      patchInventoryFilters({ status: "active", low_stock: true, expiry: "" }, { expiry: "alert" })
    ).toEqual({ status: "active", low_stock: false, expiry: "alert" });
  });

  it("selecting inactive clears alert filters", () => {
    expect(
      patchInventoryFilters({ status: "active", low_stock: true, expiry: "" }, { status: "inactive" })
    ).toEqual({ status: "inactive", low_stock: false, expiry: "" });
  });
});
