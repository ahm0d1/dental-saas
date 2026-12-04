import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider } from "@/context/ToastContext";
import { ExpenseCategory, PaymentMethod } from "@/types";
import { treasuryApi } from "../api/treasuryApi";
import { TreasuryView } from "./TreasuryView";
import { CashMovement, TreasuryClosing, TreasuryDayReport, TreasuryHistoryReport, TreasuryStatus } from "../types";

const auth = vi.hoisted(() => ({ role: "owner", permissions: {} as Record<string, boolean> }));
const api = vi.hoisted(() => ({
  status: null as TreasuryStatus | null,
  day: null as TreasuryDayReport | null,
  days: {} as Record<string, TreasuryDayReport>,
  movements: [] as CashMovement[],
  history: { days: [], totals: null } as unknown as TreasuryHistoryReport,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/icons", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/icons");
  return { ...actual, TrashBinIcon: () => null, CalenderIcon: () => null };
});

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u-1", role: auth.role, permissions: auth.permissions } }),
}));

vi.mock("../api/treasuryApi", () => ({
  treasuryApi: {
    status: () => Promise.resolve(api.status),
    day: (date: string) => Promise.resolve(api.days[date] ?? api.day),
    history: () => Promise.resolve(api.history),
    reopen: vi.fn(),
    movements: () => Promise.resolve(api.movements),
    createMovement: vi.fn(),
    deleteMovement: vi.fn(),
    closeDay: vi.fn(),
    countDay: vi.fn(),
    reviewTreasuryDay: vi.fn(),
    reviewHandover: vi.fn(),
    handOver: vi.fn(),
    receiveHandover: vi.fn(),
  },
}));

function methods(cash = "0.00"): Record<PaymentMethod, string> {
  return { cash, card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" };
}

function categories(): Record<ExpenseCategory, string> {
  return {
    electricity: "0.00",
    internet: "0.00",
    rent: "0.00",
    water: "0.00",
    salary: "0.00",
    lab: "0.00",
    other: "0.00",
  };
}

function status(overrides: Partial<TreasuryStatus> = {}): TreasuryStatus {
  return {
    today: "2026-11-06",
    current_business_date: "2026-11-06",
    last_closed_date: "2026-11-05",
    timezone: "Africa/Cairo",
    working_hours_today: { is_open: true, open: "09:00", close: "21:00" },
    auto_close_at: "2026-11-06T19:30:00Z",
    reception_close_from: null,
    pending_count_dates: [],
    pending_handover: null,
    ...overrides,
  };
}

function day(overrides: Partial<TreasuryDayReport> = {}): TreasuryDayReport {
  return {
    business_date: "2026-11-06",
    status: "open",
    blind: false,
    opening_cash: "1500.00",
    cash: {
      payments: "3000.00",
      refunds: "200.00",
      expenses: "150.00",
      movements_in: "0.00",
      movements_out: "1000.00",
      expected: "3150.00",
    },
    by_method: {
      payments: methods("3000.00"),
      refunds: methods("200.00"),
      expenses: methods("150.00"),
    },
    expenses_by_category: categories(),
    movements_by_type: {
      cash_in: "0.00",
      owner_withdrawal: "1000.00",
      bank_deposit: "0.00",
      cash_out: "0.00",
    },
    deductions: "50.00",
    closing: null,
    transactions: [
      {
        kind: "payment",
        id: "pay-1",
        direction: "in",
        amount: "500.00",
        method: "cash",
        subtype: null,
        occurred_at: "2026-11-06T10:15:00Z",
        description: "Invoice payment",
        user: { id: "u-1", name: "Mona" },
        invoice_id: "inv-1",
        patient_name: "Ahmed Ali",
      },
    ],
    ...overrides,
  };
}

function closing(overrides: Partial<TreasuryClosing> = {}): TreasuryClosing {
  return {
    expected_cash: "3150.00",
    auto_closed: false,
    closed_by: { id: "u-1", name: "Mona" },
    closed_at: "2026-11-06T18:00:00Z",
    counted_cash: "3100.00",
    difference: "-50.00",
    notes: null,
    counted_by: { id: "u-1", name: "Mona" },
    counted_at: "2026-11-06T18:05:00Z",
    needs_review: false,
    reviewed_by: null,
    reviewed_at: null,
    review_note: null,
    ...overrides,
  };
}

function renderTreasury() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <ToastProvider>
          <TreasuryView />
        </ToastProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe("TreasuryView", () => {
  beforeEach(() => {
    localStorage.setItem("dental_app_locale", "en");
    auth.role = "owner";
    auth.permissions = {};
    api.movements = [];
    api.days = {};
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("renders an open day from the report", async () => {
    api.status = status();
    api.day = day();
    renderTreasury();

    expect(await screen.findByText("Open")).toBeInTheDocument();
    expect(screen.getByText("09:00 AM - 09:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Closes automatically at 09:30 PM")).toBeInTheDocument();
    expect(screen.getByText(/1,500\.00/)).toBeInTheDocument();
    expect(screen.getByText(/3,150\.00/)).toBeInTheDocument();
    expect(screen.getByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.getByText("12:15 PM")).toBeInTheDocument();
    expect(screen.queryByText("Counted cash")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Record the cash count for these days." })).not.toBeInTheDocument();
  });

  it("renders an auto-closed day that still needs a count", async () => {
    api.status = status({ pending_count_dates: ["2026-11-05"], auto_close_at: null });
    api.day = day({
      status: "closed",
      closing: {
        expected_cash: "3150.00",
        auto_closed: true,
        closed_by: null,
        closed_at: "2026-11-06T19:30:00Z",
        counted_cash: null,
        difference: null,
        notes: null,
        counted_by: null,
        counted_at: null,
      },
    });
    renderTreasury();

    expect(await screen.findByText("Closed automatically")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Needs your attention" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nov 5, 2026" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Record the cash count for these days." })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record cash count" })).toBeInTheDocument();
  });

  it("shows the attention banner to a reviewer and the count banner to reception", async () => {
    api.day = day();
    api.status = status({
      pending_count_dates: ["2026-11-05"],
      unreviewed_dates: ["2026-11-04"],
      pending_handover: {
        id: "h-1",
        handed_by: { id: "u-2", name: "Nada" },
        handed_at: "2026-11-06T08:15:00Z",
      },
      auto_close_at: null,
    });
    const reviewer = renderTreasury();

    expect(await screen.findByRole("region", { name: "Needs your attention" })).toBeInTheDocument();
    expect(screen.getByText("Waiting for the cash count")).toBeInTheDocument();
    expect(screen.getByText("Differences to review")).toBeInTheDocument();
    expect(screen.getByText("Nada handed over at 10:15 AM")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Record the cash count for these days." })).not.toBeInTheDocument();
    reviewer.unmount();

    auth.role = "receptionist";
    api.status = status({ pending_count_dates: ["2026-11-05"], auto_close_at: null });
    renderTreasury();

    expect(await screen.findByRole("region", { name: "Record the cash count for these days." })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Needs your attention" })).not.toBeInTheDocument();
    expect(screen.queryByText("Differences to review")).not.toBeInTheDocument();
  });

  it("renders a counted difference in red when the count is short", async () => {
    api.status = status({ auto_close_at: null });
    api.day = day({
      status: "closed",
      closing: {
        expected_cash: "3150.00",
        auto_closed: false,
        closed_by: { id: "u-1", name: "Mona" },
        closed_at: "2026-11-06T18:00:00Z",
        counted_cash: "3100.00",
        difference: "-50.00",
        notes: "Short 50",
        counted_by: { id: "u-1", name: "Mona" },
        counted_at: "2026-11-06T18:05:00Z",
      },
    });
    renderTreasury();

    expect(await screen.findByText("Closed by Mona")).toBeInTheDocument();
    expect(screen.getByText("Counted cash")).toBeInTheDocument();
    const difference = screen.getByTestId("treasury-difference");
    expect(difference).toHaveClass("text-rose-600");
    expect(difference).toHaveTextContent(/50\.00/);
    expect(screen.queryByRole("button", { name: "Record cash count" })).not.toBeInTheDocument();
  });

  it("lets the owner delete a movement on an open day and hides it from reception", async () => {
    api.status = status();
    api.day = day({ transactions: [] });
    api.movements = [
      {
        id: "mov-1",
        business_date: "2026-11-06",
        type: "owner_withdrawal",
        direction: "out",
        amount: "1000.00",
        notes: "Drawer float",
        created_by: { id: "u-1", name: "Mona" },
        created_at: "2026-11-06T12:00:00Z",
      },
    ];

    auth.role = "receptionist";
    const first = renderTreasury();
    expect(await screen.findByText("Drawer float")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    first.unmount();

    auth.role = "owner";
    renderTreasury();
    expect(await screen.findByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("shows History to the owner and hides it from reception", async () => {
    api.status = status();
    api.day = day();

    auth.role = "receptionist";
    const first = renderTreasury();
    expect(await screen.findByText("Open")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "History" })).not.toBeInTheDocument();
    first.unmount();

    auth.role = "owner";
    renderTreasury();
    expect(await screen.findByRole("button", { name: "History" })).toBeInTheDocument();
  });

  it("hides add movement on a reopened past day and keeps owner delete", async () => {
    api.status = status({
      today: "2026-11-07",
      current_business_date: "2026-11-07",
      last_closed_date: "2026-11-04",
    });
    api.day = day({ business_date: "2026-11-07", transactions: [] });
    api.days["2026-11-06"] = day({
      business_date: "2026-11-06",
      status: "open",
      transactions: [],
      closing: null,
    });
    api.movements = [
      {
        id: "mov-past",
        business_date: "2026-11-06",
        type: "cash_in",
        direction: "in",
        amount: "30.00",
        notes: "Past float",
        created_by: { id: "u-1", name: "Mona" },
        created_at: "2026-11-06T12:00:00Z",
      },
    ];
    api.history = {
      days: [
        {
          business_date: "2026-11-06",
          status: "open",
          auto_closed: false,
          opening_cash: "0.00",
          cash_in: "30.00",
          cash_out: "0.00",
          expected_cash: "30.00",
          counted_cash: null,
          difference: null,
          counted_by: null,
        },
      ],
      totals: {
        payments: methods(),
        refunds: methods(),
        expenses: methods(),
        movements_in: "30.00",
        movements_out: "0.00",
        deductions: "0.00",
        difference: "0.00",
      },
    };

    renderTreasury();
    expect(await screen.findByRole("button", { name: "Add movement" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "History" }));
    fireEvent.click(await screen.findByText("Nov 6, 2026"));

    expect(await screen.findByText("Past float")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add movement" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("hides totals on a blind day and keeps the count status", async () => {
    auth.role = "receptionist";
    api.status = status({ auto_close_at: null });
    api.day = {
      business_date: "2026-11-06",
      status: "closed",
      blind: true,
      closing: {
        auto_closed: true,
        closed_by: null,
        closed_at: "2026-11-06T19:30:00Z",
        counted_cash: "3100.00",
        notes: null,
        counted_by: { id: "u-2", name: "Nada" },
        counted_at: "2026-11-06T18:05:00Z",
      },
      transactions: [
        {
          kind: "payment",
          id: "pay-1",
          direction: "in",
          amount: "500.00",
          method: "cash",
          subtype: null,
          occurred_at: "2026-11-06T10:15:00Z",
          description: "Invoice payment",
          user: { id: "u-1", name: "Mona" },
          invoice_id: "inv-1",
          patient_name: "Ahmed Ali",
        },
      ],
    };
    renderTreasury();

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.getByTestId("treasury-count-status")).toHaveTextContent("Counted by Nada at 08:05 PM");
    expect(screen.queryByText("Opening cash")).not.toBeInTheDocument();
    expect(screen.queryByText("Expected cash")).not.toBeInTheDocument();
    expect(screen.queryByText("Cash in")).not.toBeInTheDocument();
    expect(screen.queryByText("Cash out")).not.toBeInTheDocument();
    expect(screen.queryByText("Payments")).not.toBeInTheDocument();
    expect(screen.queryByText("Deductions")).not.toBeInTheDocument();
    expect(screen.queryByText("Difference")).not.toBeInTheDocument();
    expect(screen.queryByText(/1,500\.00/)).not.toBeInTheDocument();
    expect(screen.queryByText(/3,150\.00/)).not.toBeInTheDocument();
  });

  it("records a blind count without notes or a difference", async () => {
    auth.role = "receptionist";
    api.status = status({ auto_close_at: null });
    api.day = {
      business_date: "2026-11-06",
      status: "closed",
      blind: true,
      closing: {
        auto_closed: true,
        closed_by: null,
        closed_at: "2026-11-06T19:30:00Z",
        counted_cash: null,
        notes: null,
        counted_by: null,
        counted_at: null,
      },
      transactions: [],
    };
    renderTreasury();

    fireEvent.click(await screen.findByRole("button", { name: "Record cash count" }));
    expect(screen.queryByText(/Expected cash/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("count-difference")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Counted cash" }), { target: { value: "100" } });
    const buttons = screen.getAllByRole("button", { name: "Record cash count" });
    fireEvent.click(buttons[buttons.length - 1]);

    expect(await screen.findByText("Count recorded")).toBeInTheDocument();
    expect(screen.queryByText("Difference")).not.toBeInTheDocument();
    expect(treasuryApi.countDay).toHaveBeenCalledWith("2026-11-06", {
      counted_cash: "100.00",
      notes: undefined,
    });
  });

  it("offers hand-over when nothing is waiting", async () => {
    auth.role = "receptionist";
    api.status = status();
    api.day = day();
    renderTreasury();

    expect(await screen.findByRole("button", { name: "Hand over the drawer" })).toBeInTheDocument();
    expect(screen.queryByTestId("handover-waiting")).not.toBeInTheDocument();
    expect(screen.queryByTestId("handover-receive")).not.toBeInTheDocument();
  });

  it("asks the next person to receive a pending hand-over", async () => {
    auth.role = "receptionist";
    api.status = status({
      pending_handover: {
        id: "h-9",
        handed_by: { id: "u-2", name: "Nada" },
        handed_at: "2026-11-06T18:05:00Z",
      },
    });
    api.day = day();
    renderTreasury();

    expect(await screen.findByTestId("handover-receive")).toHaveTextContent(
      "Nada handed over the drawer at 08:05 PM. Count it and receive it.",
    );
    expect(screen.getByRole("button", { name: "Receive the drawer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hand over the drawer" })).not.toBeInTheDocument();
  });

  it("tells the person who handed over to wait", async () => {
    auth.role = "receptionist";
    api.status = status({
      pending_handover: {
        id: "h-9",
        handed_by: { id: "u-1", name: "Mona" },
        handed_at: "2026-11-06T18:05:00Z",
      },
    });
    api.day = day();
    renderTreasury();

    expect(await screen.findByTestId("handover-waiting")).toHaveTextContent(
      "Waiting for the next person to receive the drawer.",
    );
    expect(screen.queryByRole("button", { name: "Hand over the drawer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Receive the drawer" })).not.toBeInTheDocument();
  });

  it("hides the hand-over prompt from the owner", async () => {
    api.status = status({
      pending_handover: {
        id: "h-9",
        handed_by: { id: "u-2", name: "Nada" },
        handed_at: "2026-11-06T18:05:00Z",
      },
    });
    api.day = day();
    renderTreasury();

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hand over the drawer" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("handover-receive")).not.toBeInTheDocument();
  });

  it("offers no new hand-over once today is closed but still asks to receive a pending one", async () => {
    auth.role = "receptionist";
    api.status = status({ current_business_date: "2026-11-07", last_closed_date: "2026-11-06" });
    api.day = day({ business_date: "2026-11-07" });
    const view = renderTreasury();

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hand over the drawer" })).not.toBeInTheDocument();
    view.unmount();

    api.status = status({
      current_business_date: "2026-11-07",
      last_closed_date: "2026-11-06",
      pending_handover: {
        id: "h-9",
        handed_by: { id: "u-2", name: "Nada" },
        handed_at: "2026-11-06T18:05:00Z",
      },
    });
    renderTreasury();

    expect(await screen.findByTestId("handover-receive")).toBeInTheDocument();
  });

  it("offers the next hand-over only to whoever holds the drawer", async () => {
    auth.role = "receptionist";
    api.status = status({ drawer_holder: { id: "u-2", name: "Nada" } });
    api.day = day();
    const view = renderTreasury();

    expect(await screen.findByTestId("handover-holder")).toHaveTextContent("The drawer is with Nada.");
    expect(screen.queryByRole("button", { name: "Hand over the drawer" })).not.toBeInTheDocument();
    view.unmount();

    api.status = status({ drawer_holder: { id: "u-1", name: "Mona" } });
    renderTreasury();

    expect(await screen.findByRole("button", { name: "Hand over the drawer" })).toBeInTheDocument();
    expect(screen.queryByTestId("handover-holder")).not.toBeInTheDocument();
  });

  it("submits a hand-over count from the page", async () => {
    auth.role = "receptionist";
    api.status = status();
    api.day = day();
    renderTreasury();

    fireEvent.click(await screen.findByRole("button", { name: "Hand over the drawer" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Counted cash" }), { target: { value: "680" } });
    const buttons = screen.getAllByRole("button", { name: "Hand over the drawer" });
    fireEvent.click(buttons[buttons.length - 1]);

    expect(await screen.findByText("Drawer handed over.")).toBeInTheDocument();
    expect(treasuryApi.handOver).toHaveBeenCalledWith({ counted_cash: "680.00", notes: undefined });
  });

  it("shows hand-over amounts to the owner and hides them on a blind day", async () => {
    const handover = {
      id: "h-1",
      business_date: "2026-11-06",
      status: "received" as const,
      handed_by: { id: "u-1", name: "Mona" },
      handed_at: "2026-11-06T08:15:00Z",
      expected_cash: "700.00",
      handed_cash: "680.00",
      handover_difference: "-20.00",
      notes: "Drawer was short",
      received_by: { id: "u-2", name: "Nada" },
      received_at: "2026-11-06T12:05:00Z",
      received_expected: "680.00",
      received_cash: "675.00",
      receive_difference: "-5.00",
      received_notes: "Still short",
    };

    auth.role = "receptionist";
    api.status = status();
    api.day = {
      business_date: "2026-11-06",
      status: "open",
      blind: true,
      closing: null,
      transactions: [],
      handovers: [handover],
    };
    const blind = renderTreasury();
    expect(await screen.findByText("Handed by Mona at 10:15 AM")).toBeInTheDocument();
    expect(screen.getByText("Received by Nada at 02:05 PM")).toBeInTheDocument();
    expect(screen.getByText("Received")).toBeInTheDocument();
    expect(screen.queryByText("Expected")).not.toBeInTheDocument();
    expect(screen.queryByText("Drawer was short")).not.toBeInTheDocument();
    expect(screen.queryByText(/700\.00/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("handover-difference")).not.toBeInTheDocument();
    blind.unmount();

    auth.role = "owner";
    api.status = status();
    api.day = day({ handovers: [handover], transactions: [] });
    renderTreasury();

    expect(await screen.findByText("Handed by Mona at 10:15 AM")).toBeInTheDocument();
    expect(screen.getByText("Drawer was short")).toBeInTheDocument();
    expect(screen.getByText("Still short")).toBeInTheDocument();
    const differences = screen.getAllByTestId("handover-difference");
    expect(differences[0]).toHaveClass("text-rose-600");
    expect(differences[0]).toHaveTextContent(/20\.00/);
    expect(differences[1]).toHaveClass("text-rose-600");
    expect(differences[1]).toHaveTextContent(/5\.00/);
  });

  it("hides by person and drawer periods when a non-blind day omits them", async () => {
    api.status = status();
    api.day = day();
    renderTreasury();

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "By person" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Drawer periods" })).not.toBeInTheDocument();
  });

  it("hides by person and drawer periods when both arrays are empty", async () => {
    api.status = status();
    api.day = day({ by_user: [], periods: [] });
    renderTreasury();

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "By person" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Drawer periods" })).not.toBeInTheDocument();
  });

  it("hides drawer periods when the only period has no hand-over", async () => {
    api.status = status();
    api.day = day({
      handovers: [],
      periods: [
        {
          holder: null,
          from: null,
          to: null,
          ends_with: "open",
          opening: "1500.00",
          expected: "1600.00",
          counted: null,
          difference: null,
        },
      ],
    });
    renderTreasury();

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Drawer periods" })).not.toBeInTheDocument();
    expect(screen.queryByText("Unassigned")).not.toBeInTheDocument();
  });

  it("shows drawer periods when the day has a hand-over", async () => {
    api.status = status();
    api.day = day({
      handovers: [
        {
          id: "h-1",
          business_date: "2026-11-06",
          status: "pending",
          handed_by: { id: "u-1", name: "Mona" },
          handed_at: "2026-11-06T12:00:00Z",
        },
      ],
      periods: [
        {
          holder: { id: "u-1", name: "Mona" },
          from: "2026-11-06T08:00:00Z",
          to: "2026-11-06T12:00:00Z",
          ends_with: "handover",
          opening: "1500.00",
          expected: "1600.00",
          counted: "1580.00",
          difference: "-20.00",
        },
        {
          holder: null,
          from: "2026-11-06T12:00:00Z",
          to: null,
          ends_with: "open",
          opening: "1580.00",
          expected: "1580.00",
          counted: null,
          difference: null,
        },
      ],
    });
    renderTreasury();

    expect(await screen.findByRole("heading", { name: "Drawer periods" })).toBeInTheDocument();
    expect(screen.getByText("10:00 AM – 02:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
  });

  it("shows by person, drawer periods, and the payment deduction on a full day", async () => {
    api.status = status({ auto_close_at: null });
    api.day = day({
      transactions: [
        {
          kind: "payment",
          id: "pay-1",
          direction: "in",
          amount: "100.00",
          method: "cash",
          subtype: null,
          occurred_at: "2026-11-06T10:15:00Z",
          description: "Invoice payment",
          user: { id: "u-1", name: "Mona" },
          invoice_id: "inv-1",
          patient_name: "Ahmed Ali",
          deduct_amount: "15.00",
          deduct_reason: "Staff discount",
        },
      ],
      by_user: [
        {
          user: { id: "u-1", name: "Mona" },
          payments: { cash: "100.00", card: "40.00", instapay: "12.00", wallet: "8.00", transfer: "10.00", other: "0.00" },
          deductions: "15.00",
          refunds: { cash: "5.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          expenses: { cash: "20.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          movements_in: "0.00",
          movements_out: "0.00",
          cash_net: "75.00",
        },
        {
          user: null,
          payments: { cash: "0.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          deductions: "0.00",
          refunds: { cash: "0.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          expenses: { cash: "0.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          movements_in: "0.00",
          movements_out: "0.00",
          cash_net: "0.00",
        },
      ],
      handovers: [
        {
          id: "h-1",
          business_date: "2026-11-06",
          status: "pending",
          handed_by: { id: "u-1", name: "Mona" },
          handed_at: "2026-11-06T10:00:00Z",
        },
      ],
      periods: [
        {
          holder: { id: "u-1", name: "Mona" },
          from: "2026-11-06T08:00:00Z",
          to: "2026-11-06T12:00:00Z",
          ends_with: "handover",
          opening: "1500.00",
          expected: "1600.00",
          counted: "1580.00",
          difference: "-20.00",
        },
        {
          holder: null,
          from: "2026-11-06T12:00:00Z",
          to: null,
          ends_with: "open",
          opening: "1580.00",
          expected: "1580.00",
          counted: null,
          difference: null,
        },
      ],
    });
    renderTreasury();

    expect(await screen.findByRole("table", { name: "By person" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Cash collected" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "InstaPay" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Mobile wallet" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Other" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Cash net" })).toBeInTheDocument();
    const byPerson = screen.getByRole("table", { name: "By person" });
    expect(within(byPerson).getByRole("cell", { name: "Unknown" })).toBeInTheDocument();
    expect(within(byPerson).getByRole("cell", { name: /100\.00/ })).toBeInTheDocument();
    expect(within(byPerson).getByRole("cell", { name: /75\.00/ })).toBeInTheDocument();
    expect(screen.getByText("10:00 AM – 02:00 PM")).toBeInTheDocument();
    expect(screen.getByText("From 02:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
    expect(screen.getByText("Not counted yet")).toBeInTheDocument();
    const difference = screen.getByTestId("period-difference");
    expect(difference).toHaveClass("text-rose-600");
    expect(difference).toHaveTextContent(/20\.00/);
    expect(screen.getByText(/Deduct EGP\s*15\.00 · Staff discount/)).toBeInTheDocument();
  });

  it("hides by person, drawer periods, and the deduction on a blind day", async () => {
    auth.role = "receptionist";
    api.status = status({ auto_close_at: null });
    api.day = {
      business_date: "2026-11-06",
      status: "open",
      blind: true,
      closing: null,
      transactions: [
        {
          kind: "payment",
          id: "pay-1",
          direction: "in",
          amount: "100.00",
          method: "cash",
          subtype: null,
          occurred_at: "2026-11-06T10:15:00Z",
          description: "Invoice payment",
          user: { id: "u-1", name: "Mona" },
          invoice_id: "inv-1",
          patient_name: "Ahmed Ali",
          deduct_amount: "15.00",
          deduct_reason: "Staff discount",
        },
      ],
      by_user: [
        {
          user: null,
          payments: { cash: "100.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          deductions: "15.00",
          refunds: { cash: "0.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          expenses: { cash: "0.00", card: "0.00", instapay: "0.00", wallet: "0.00", transfer: "0.00", other: "0.00" },
          movements_in: "0.00",
          movements_out: "0.00",
          cash_net: "100.00",
        },
      ],
      periods: [
        {
          holder: null,
          from: null,
          to: null,
          ends_with: "open",
          opening: "1500.00",
          expected: "1600.00",
          counted: null,
          difference: null,
        },
      ],
    };
    renderTreasury();

    expect(await screen.findByText("Ahmed Ali")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "By person" })).not.toBeInTheDocument();
    expect(screen.queryByText("Drawer periods")).not.toBeInTheDocument();
    expect(screen.queryByText("Unknown")).not.toBeInTheDocument();
    expect(screen.queryByText("Unassigned")).not.toBeInTheDocument();
    expect(screen.queryByText("Not counted yet")).not.toBeInTheDocument();
    expect(screen.queryByText(/Staff discount/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Deduct/)).not.toBeInTheDocument();
  });

  it("lets a reviewer mark a day difference as reviewed", async () => {
    api.status = status();
    api.day = day({ status: "closed", closing: closing({ needs_review: true }) });
    renderTreasury();

    fireEvent.click(await screen.findByRole("button", { name: "Mark as reviewed" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Review note (optional)" }), {
      target: { value: "  Accepted  " },
    });
    const submit = screen.getAllByRole("button", { name: "Mark as reviewed" });
    fireEvent.click(submit[submit.length - 1]);

    await waitFor(() => {
      expect(treasuryApi.reviewTreasuryDay).toHaveBeenCalledWith("2026-11-06", "Accepted");
    });
  });

  it("shows the count difference since the last hand-over and reviews it there", async () => {
    api.status = status();
    api.day = day({
      status: "closed",
      closing: closing({ difference: "-150.00", count_expected_cash: "3150.00", count_difference: "-50.00", needs_review: true }),
    });
    renderTreasury();

    expect(await screen.findByTestId("treasury-difference")).toHaveTextContent(/150\.00/);
    const countDifference = screen.getByTestId("treasury-count-difference");
    expect(countDifference).toHaveTextContent(/50\.00/);
    expect(countDifference).toHaveClass("text-rose-600");
    expect(countDifference.parentElement).toContainElement(screen.getByRole("button", { name: "Mark as reviewed" }));
  });

  it("shows one difference when there was no hand-over", async () => {
    api.status = status();
    api.day = day({ status: "closed", closing: closing({ count_difference: "-50.00" }) });
    renderTreasury();

    expect(await screen.findByTestId("treasury-difference")).toHaveTextContent(/50\.00/);
    expect(screen.queryByTestId("treasury-count-difference")).not.toBeInTheDocument();
  });

  it("warns when counting a day that is over", async () => {
    auth.role = "receptionist";
    api.status = status({ pending_count_dates: ["2026-11-05"] });
    api.day = day({
      business_date: "2026-11-05",
      status: "closed",
      blind: true,
      closing: closing({ counted_cash: null, counted_by: null, counted_at: null }),
    });
    api.days = { "2026-11-05": api.day };
    renderTreasury();

    fireEvent.click(await screen.findByRole("button", { name: "Record count for Nov 5, 2026" }));
    fireEvent.click(await screen.findByRole("button", { name: "Record cash count" }));
    expect(screen.getByTestId("past-day-count-warning")).toBeInTheDocument();
  });

  it("hides mark reviewed unless a reviewer has a difference to review", async () => {
    api.status = status();
    api.day = day({ status: "closed", closing: closing({ needs_review: false }) });
    const settled = renderTreasury();
    expect(await screen.findByTestId("treasury-difference")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as reviewed" })).not.toBeInTheDocument();
    settled.unmount();

    auth.permissions = { "treasury:review": false };
    api.day = day({
      status: "closed",
      closing: closing({ needs_review: true }),
      handovers: [
        {
          id: "h-open",
          business_date: "2026-11-06",
          status: "received",
          handed_by: { id: "u-1", name: "Mona" },
          handed_at: "2026-11-06T08:15:00Z",
          needs_review: true,
        },
      ],
      transactions: [],
    });
    const unreviewed = renderTreasury();
    expect(await screen.findByTestId("treasury-difference")).toBeInTheDocument();
    expect(screen.getByText("Handed by Mona at 10:15 AM")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as reviewed" })).not.toBeInTheDocument();
    unreviewed.unmount();

    auth.permissions = {};
    api.day = {
      business_date: "2026-11-06",
      status: "closed",
      blind: true,
      closing: closing({ needs_review: true }),
      transactions: [],
      handovers: [
        {
          id: "h-blind",
          business_date: "2026-11-06",
          status: "received",
          handed_by: { id: "u-1", name: "Mona" },
          handed_at: "2026-11-06T08:15:00Z",
          needs_review: true,
        },
      ],
    };
    renderTreasury();
    expect(await screen.findByText("Handed by Mona at 10:15 AM")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as reviewed" })).not.toBeInTheDocument();
  });

  it("shows who reviewed a day difference", async () => {
    api.status = status();
    api.day = day({
      status: "closed",
      closing: closing({
        needs_review: false,
        reviewed_by: { id: "u-1", name: "Mona" },
        reviewed_at: "2026-11-06T18:05:00Z",
        review_note: "Accepted the short count",
      }),
    });
    renderTreasury();

    expect(await screen.findByText("Reviewed by Mona at 08:05 PM")).toBeInTheDocument();
    expect(screen.getByText("Accepted the short count")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as reviewed" })).not.toBeInTheDocument();
  });

  it("reviews a hand-over difference and shows the reviewed line", async () => {
    const handover = {
      id: "h-1",
      business_date: "2026-11-06",
      status: "received" as const,
      handed_by: { id: "u-1", name: "Mona" },
      handed_at: "2026-11-06T08:15:00Z",
      expected_cash: "700.00",
      handed_cash: "680.00",
      handover_difference: "-20.00",
      notes: null,
      needs_review: true,
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
    };
    api.status = status();
    api.day = day({ handovers: [handover], transactions: [] });
    const pending = renderTreasury();

    fireEvent.click(await screen.findByRole("button", { name: "Mark as reviewed" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Review note (optional)" }), {
      target: { value: "  Shift checked  " },
    });
    const submit = screen.getAllByRole("button", { name: "Mark as reviewed" });
    fireEvent.click(submit[submit.length - 1]);

    await waitFor(() => {
      expect(treasuryApi.reviewHandover).toHaveBeenCalledWith("h-1", "Shift checked");
    });
    pending.unmount();

    api.day = day({
      handovers: [
        {
          ...handover,
          needs_review: false,
          reviewed_by: { id: "u-2", name: "Nada" },
          reviewed_at: "2026-11-06T12:05:00Z",
          review_note: "Owner accepted",
        },
      ],
      transactions: [],
    });
    renderTreasury();

    expect(await screen.findByText("Reviewed by Nada at 02:05 PM")).toBeInTheDocument();
    expect(screen.getByText("Owner accepted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as reviewed" })).not.toBeInTheDocument();
  });

  it("shows deleted entries and earlier closings on a full day and hides them when blind or absent", async () => {
    api.status = status();
    api.day = day();
    const absent = renderTreasury();
    expect(await screen.findByText("Open")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Deleted entries" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Earlier closings of this day" })).not.toBeInTheDocument();
    absent.unmount();

    api.day = day({
      deleted_transactions: [
        {
          kind: "payment",
          id: "pay-del",
          direction: "in",
          amount: "40.00",
          method: "cash",
          subtype: null,
          occurred_at: "2026-11-06T09:00:00Z",
          description: null,
          user: null,
          patient_name: "Deleted Patient",
          deleted_at: "2026-11-06T09:30:00Z",
          deleted_by: { id: "u-1", name: "Mona" },
        },
      ],
      earlier_closings: [
        {
          opening_cash: "1500.00",
          expected_cash: "2000.00",
          auto_closed: false,
          closed_by: { id: "u-1", name: "Mona" },
          closed_at: "2026-11-06T15:00:00Z",
          counted_cash: "2000.00",
          difference: "0.00",
          notes: null,
          counted_by: { id: "u-1", name: "Mona" },
          counted_at: "2026-11-06T15:05:00Z",
          reviewed_by: null,
          reviewed_at: null,
          review_note: null,
          reopened_by: { id: "u-1", name: "Mona" },
          reopened_at: "2026-11-06T16:00:00Z",
        },
      ],
    });
    const full = renderTreasury();
    expect(await screen.findByRole("heading", { name: "Deleted entries" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Earlier closings of this day" })).toBeInTheDocument();
    full.unmount();

    api.day = {
      business_date: "2026-11-06",
      status: "open",
      blind: true,
      closing: null,
      transactions: [],
      deleted_transactions: [
        {
          kind: "payment",
          id: "pay-del",
          direction: "in",
          amount: "40.00",
          method: "cash",
          subtype: null,
          occurred_at: "2026-11-06T09:00:00Z",
          description: null,
          user: null,
          deleted_at: "2026-11-06T09:30:00Z",
          deleted_by: { id: "u-1", name: "Mona" },
        },
      ],
      earlier_closings: [
        {
          opening_cash: "0.00",
          expected_cash: "0.00",
          auto_closed: true,
          closed_by: null,
          closed_at: "2026-11-06T15:00:00Z",
          counted_cash: null,
          difference: null,
          notes: null,
          counted_by: null,
          counted_at: null,
          reviewed_by: null,
          reviewed_at: null,
          review_note: null,
          reopened_by: null,
          reopened_at: "2026-11-06T16:00:00Z",
        },
      ],
    };
    renderTreasury();
    expect(await screen.findByText("Open")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Deleted entries" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Earlier closings of this day" })).not.toBeInTheDocument();
  });
});
