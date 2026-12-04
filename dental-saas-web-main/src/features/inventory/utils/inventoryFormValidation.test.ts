import { describe, expect, it } from "vitest";
import { getInventoryFormValidationErrors, isInventoryExpiryPast } from "./inventoryFormValidation";

const baseValues = {
  name: "Gloves",
  unit: "box",
  costPrice: 10 as number | "",
  expiryDate: "",
  supplier: "",
  minimumThreshold: "" as number | "",
};

describe("getInventoryFormValidationErrors", () => {
  it("requires cost price on create", () => {
    const errors = getInventoryFormValidationErrors(
      { ...baseValues, costPrice: "" },
      { requireCostPrice: true }
    );
    expect(errors.cost_price).toBe("inventory.validation.costPriceRequired");
  });

  it("rejects negative cost price", () => {
    const errors = getInventoryFormValidationErrors(
      { ...baseValues, costPrice: -1 },
      { requireCostPrice: true }
    );
    expect(errors.cost_price).toBe("inventory.validation.costPriceNegative");
  });

  it("passes with valid cost price", () => {
    const errors = getInventoryFormValidationErrors(baseValues, { requireCostPrice: true });
    expect(errors.cost_price).toBeUndefined();
  });
});

describe("isInventoryExpiryPast", () => {
  it("returns false for empty dates", () => {
    expect(isInventoryExpiryPast(null)).toBe(false);
    expect(isInventoryExpiryPast(undefined)).toBe(false);
  });

  it("detects past expiry", () => {
    expect(isInventoryExpiryPast("2000-01-01")).toBe(true);
  });
});
