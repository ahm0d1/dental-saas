import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider } from "@/context/ToastContext";
import { PaymentMethod } from "@/types";
import { TreasuryHistory } from "./TreasuryHistory";
import { TreasuryHistoryDay, TreasuryHistoryReport, TreasuryStatus } from "../types";

vi.mock("@/icons", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/icons");
  return { ...actual, CalenderIcon: () => null };
});

const api = vi.hoisted(() => ({
  history: null as TreasuryHistoryReport | null,
}));

vi.mock("../api/treasuryApi", () => ({
  treasuryApi: {
    history: () => Promise.resolve(api.history),
    reopen: vi.fn(),
    countDay: vi.fn(),
  },
}));

function methods(card = "0.00"): Record<PaymentMethod, string> {
  return { cash: "0.00", card, instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" };
}

function row(overrides: Partial<TreasuryHistoryDay> & Pick<TreasuryHistoryDay, "business_date" | "status">): TreasuryHistoryDay {
  return {
    auto_closed: false,
    opening_cash: "100.00",
    cash_in: "50.00",
    cash_out: "20.00",
    expected_cash: "130.00",
    counted_cash: null,
    difference: null,
    counted_by: null,
    ...overrides,
  };
}

function status(lastClosed: string | null): TreasuryStatus {
  return {
    today: "2026-11-06",
    current_business_date: "2026-11-06",
    last_closed_date: lastClosed,
    timezone: "Africa/Cairo",
    working_hours_today: { is_open: true, open: "09:00", close: "21:00" },
    auto_close_at: null,
    reception_close_from: null,
    pending_count_dates: [],
    pending_handover: null,
  };
}

function renderHistory(canReopen: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <ToastProvider>
          <TreasuryHistory
            status={status("2026-11-04")}
            canReopen={canReopen}
            canClose
            onOpenDay={() => undefined}
          />
        </ToastProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe("TreasuryHistory", () => {
  beforeEach(() => {
    localStorage.setItem("dental_app_locale", "en");
    api.history = {
      days: [
        row({
          business_date: "2026-11-04",
          status: "closed",
          counted_cash: "120.00",
          difference: "-10.00",
          counted_by: { id: "u-1", name: "Mona" },
        }),
        row({
          business_date: "2026-11-05",
          status: "closed",
          auto_closed: true,
          counted_cash: null,
        }),
        row({ business_date: "2026-11-06", status: "open" }),
      ],
      totals: {
        payments: methods("4321.50"),
        refunds: methods(),
        expenses: methods(),
        movements_in: "15.00",
        movements_out: "4.00",
        deductions: "8.00",
        difference: "-12.34",
      },
    };
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("offers reopen only on the last closed day and a count only when that count is missing", async () => {
    renderHistory(true);

    expect(await screen.findByRole("button", { name: "Reopen Nov 4, 2026" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Reopen/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Record cash count for Nov 5, 2026" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record cash count for Nov 4, 2026" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record cash count for Nov 6, 2026" })).not.toBeInTheDocument();
    expect(screen.getByText("Mona")).toBeInTheDocument();

    expect(screen.getByText(/4,321\.50/)).toBeInTheDocument();
    const difference = screen.getByTestId("treasury-history-difference");
    expect(difference).toHaveClass("text-rose-600");
    expect(difference).toHaveTextContent(/12\.34/);
  });

  it("shows the counter's own difference only when a hand-over explains part of the day", async () => {
    api.history!.days[0] = { ...api.history!.days[0], count_difference: "0.00" };
    renderHistory(true);

    expect(await screen.findByText("Since the last hand-over: EGP 0.00")).toBeInTheDocument();
    expect(screen.getByText("Mona")).toBeInTheDocument();
  });

  it("hides the counter's own difference when it equals the day difference", async () => {
    api.history!.days[0] = { ...api.history!.days[0], count_difference: "-10.00" };
    renderHistory(true);

    expect(await screen.findByText("Mona")).toBeInTheDocument();
    expect(screen.queryByText(/Since the last hand-over/)).not.toBeInTheDocument();
  });

  it("hides reopen when the user lacks treasury:reopen", async () => {
    renderHistory(false);

    expect(await screen.findByText("Nov 4, 2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reopen/ })).not.toBeInTheDocument();
  });
});
