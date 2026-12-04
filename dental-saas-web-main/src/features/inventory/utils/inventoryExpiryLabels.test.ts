import { describe, expect, it } from "vitest";
import { expiryBadgeKind, expiryBadgeLabelKey } from "./inventoryExpiryLabels";
import { InventoryItem } from "@/types";

function item(partial: Partial<InventoryItem>): InventoryItem {
  return {
    id: "1",
    name: "Test",
    unit: "box",
    cost_price: 1,
    current_quantity: 5,
    is_low_stock: false,
    is_expired: false,
    is_expiring_soon: false,
    days_to_expiry: null,
    is_active: true,
    ...partial,
  };
}

describe("inventoryExpiryLabels", () => {
  it("classifies expired and expiring soon from API flags", () => {
    expect(expiryBadgeKind(item({ expiry_date: "2024-01-01", is_expired: true }))).toBe("expired");
    expect(
      expiryBadgeKind(item({ expiry_date: "2024-06-01", is_expiring_soon: true, is_expired: false }))
    ).toBe("soon");
    expect(expiryBadgeKind(item({ expiry_date: null }))).toBe("none");
  });

  it("returns label keys for badges", () => {
    expect(
      expiryBadgeLabelKey(
        item({ expiry_date: "2024-01-01", is_expired: true, days_to_expiry: -3 })
      )
    ).toBe("expired");
    expect(
      expiryBadgeLabelKey(
        item({ expiry_date: "2024-06-01", is_expiring_soon: true, days_to_expiry: 0 })
      )
    ).toBe("today");
    expect(
      expiryBadgeLabelKey(
        item({ expiry_date: "2024-06-10", is_expiring_soon: true, days_to_expiry: 9 })
      )
    ).toBe("inDays");
  });
});
