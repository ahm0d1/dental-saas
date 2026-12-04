import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { InventoryAlertsCard } from "./InventoryAlertsCard";
import { InventoryItem } from "@/types";
import {
  getInventoryAlertsTotalCount,
  inventoryAlertsOverflowCount,
  inventoryAlertsUsesDualColumns,
  shouldShowInventoryAlertsCard,
} from "./inventoryAlertsCardUtils";

const mockCanView = vi.fn(() => true);

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (key: string, fallback: string) => fallback,
    formatNumber: (n: number) => String(n),
  }),
  usePermissions: () => ({
    canViewInventoryAlerts: mockCanView(),
  }),
}));

vi.mock("@/icons", () => ({
  AlertIcon: () => null,
  BoxCubeIcon: () => null,
}));

function item(partial: Partial<InventoryItem> & { id: string; name: string }): InventoryItem {
  return {
    unit: "box",
    cost_price: 1,
    current_quantity: 2,
    minimum_threshold: 10,
    is_low_stock: true,
    is_expired: false,
    is_expiring_soon: true,
    days_to_expiry: 5,
    is_active: true,
    expiry_date: "2026-12-01",
    ...partial,
  };
}

afterEach(() => {
  cleanup();
  mockCanView.mockReturnValue(true);
});

describe("inventoryAlertsCardUtils", () => {
  it("computes total count", () => {
    expect(getInventoryAlertsTotalCount([item({ id: "1", name: "A" })], [])).toBe(1);
    expect(
      getInventoryAlertsTotalCount(
        [item({ id: "1", name: "A" })],
        [item({ id: "2", name: "B" }), item({ id: "3", name: "C" })]
      )
    ).toBe(3);
  });

  it("dual columns only when both sections have items", () => {
    expect(inventoryAlertsUsesDualColumns(1, 0)).toBe(false);
    expect(inventoryAlertsUsesDualColumns(0, 2)).toBe(false);
    expect(inventoryAlertsUsesDualColumns(1, 1)).toBe(true);
  });

  it("overflow count for +N more", () => {
    expect(inventoryAlertsOverflowCount(3)).toBe(0);
    expect(inventoryAlertsOverflowCount(5)).toBe(2);
  });

  it("shouldShow respects permission and empty state", () => {
    expect(shouldShowInventoryAlertsCard(false, false, [item({ id: "1", name: "A" })], [])).toBe(
      false
    );
    expect(shouldShowInventoryAlertsCard(true, false, [], [])).toBe(false);
    expect(shouldShowInventoryAlertsCard(true, true, [], [])).toBe(true);
    expect(shouldShowInventoryAlertsCard(true, false, [item({ id: "1", name: "A" })], [])).toBe(
      true
    );
  });
});

describe("InventoryAlertsCard", () => {
  it("renders both sections and total badge", () => {
    render(
      <InventoryAlertsCard
        isLoading={false}
        lowStockItems={[item({ id: "1", name: "Gloves" })]}
        expiryAlertItems={[item({ id: "2", name: "Gauze", is_expired: true, days_to_expiry: -1 })]}
      />
    );

    expect(screen.getByText("Inventory alerts")).toBeInTheDocument();
    expect(screen.getByTestId("inventory-alerts-total")).toHaveTextContent("2");
    expect(screen.getByText("Low stock")).toBeInTheDocument();
    expect(screen.getByText("Expiring & expired")).toBeInTheDocument();
    expect(screen.getByText("Gloves")).toBeInTheDocument();
    expect(screen.getByText("Gauze")).toBeInTheDocument();
  });

  it("renders only low stock section when expiry is empty", () => {
    render(
      <InventoryAlertsCard
        isLoading={false}
        lowStockItems={[item({ id: "1", name: "Only low" })]}
        expiryAlertItems={[]}
      />
    );

    expect(screen.getByText("Low stock")).toBeInTheDocument();
    expect(screen.queryByText("Expiring & expired")).not.toBeInTheDocument();
  });

  it("renders nothing when both lists are empty", () => {
    const { container } = render(
      <InventoryAlertsCard isLoading={false} lowStockItems={[]} expiryAlertItems={[]} />
    );

    expect(container.firstChild).toBeNull();
  });

  it("shows +N more when more than three low-stock items", () => {
    const many = Array.from({ length: 5 }, (_, i) =>
      item({ id: String(i), name: `Item ${i}` })
    );

    render(
      <InventoryAlertsCard isLoading={false} lowStockItems={many} expiryAlertItems={[]} />
    );

    expect(screen.getByText("+2 more")).toBeInTheDocument();
    expect(screen.queryByText("Item 4")).not.toBeInTheDocument();
  });

  it("returns null without inventory alerts permission", () => {
    mockCanView.mockReturnValue(false);

    const { container } = render(
      <InventoryAlertsCard
        isLoading={false}
        lowStockItems={[item({ id: "1", name: "X" })]}
        expiryAlertItems={[]}
      />
    );

    expect(container.firstChild).toBeNull();
  });
});
