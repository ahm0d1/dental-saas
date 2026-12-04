import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DashboardMetrics } from "./DashboardMetrics";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/hooks", () => ({
  useAuth: () => ({ user: { role: "owner" } }),
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    formatCurrency: (n: number) => `$${n}`,
    formatNumber: (n: number) => String(n),
  }),
}));

vi.mock("@/icons", () => ({
  GroupIcon: () => null,
  CalenderIcon: () => null,
  DollarLineIcon: () => null,
  BoxCubeIcon: () => null,
  BoxIcon: () => null,
  CheckCircleIcon: () => null,
  TimeIcon: () => null,
}));

const baseProps = {
  totalPatients: 10,
  todayAppointments: [],
  invoices: [{ id: "1", patient_id: "p1", total_amount: 500, remaining_amount: 200, status: "unpaid" as const }],
  lowStockCount: 0,
  enableLowStockMetric: false,
  showFinancialMetrics: true,
  isLoading: false,
};

describe("DashboardMetrics outstanding balance tile", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the KPI value when the user may view dashboard financials", () => {
    render(
      <DashboardMetrics
        {...baseProps}
        showOutstandingBalanceTile
        totalInvoicedAllTime={5000}
        outstandingBalanceAllTime={1250}
      />
    );

    expect(screen.getByText("Outstanding")).toBeTruthy();
    expect(screen.getByText("$1250")).toBeTruthy();
    expect(
      screen.getByText(
        "Remaining balance on open invoices after payments, deductions, and refunds."
      )
    ).toBeTruthy();
  });

  it("does not render the outstanding tile without dashboard financials permission", () => {
    render(
      <DashboardMetrics
        {...baseProps}
        showFinancialMetrics
        showOutstandingBalanceTile={false}
        outstandingBalanceAllTime={1250}
      />
    );

    expect(screen.queryByText("Outstanding")).toBeNull();
    expect(screen.queryByText("$1250")).toBeNull();
  });

  it("keeps outstanding visible when low stock is also present", () => {
    render(
      <DashboardMetrics
        {...baseProps}
        showOutstandingBalanceTile
        enableLowStockMetric
        lowStockCount={4}
        totalInvoicedAllTime={5000}
        outstandingBalanceAllTime={1250}
      />
    );

    expect(screen.getByText("Outstanding")).toBeTruthy();
    expect(screen.getByText("$1250")).toBeTruthy();
    expect(screen.queryByText("Low Stock Supplies")).toBeNull();
  });
});
