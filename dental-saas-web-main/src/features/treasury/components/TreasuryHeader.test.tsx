import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TreasuryHeader } from "./TreasuryHeader";
import { TreasuryDayReport, TreasuryStatus } from "../types";

const auth = vi.hoisted(() => ({ history: false }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en" as const,
  }),
  useCan: (action?: string) => (action === "treasury:history" ? auth.history : false),
}));

function status(overrides: Partial<TreasuryStatus> = {}): TreasuryStatus {
  return {
    today: "2026-11-06",
    current_business_date: "2026-11-06",
    last_closed_date: "2026-11-05",
    timezone: "Africa/Cairo",
    working_hours_today: { is_open: true, open: "09:00", close: "21:00" },
    auto_close_at: "2026-11-06T19:30:00Z",
    reception_close_from: "2026-11-06T19:00:00Z",
    pending_count_dates: [],
    pending_handover: null,
    ...overrides,
  };
}

function openDay(date = "2026-11-06"): TreasuryDayReport {
  return {
    business_date: date,
    status: "open",
    blind: true,
    closing: null,
    transactions: [],
  };
}

function renderHeader(selectedDate = status().today, overrides: Partial<TreasuryStatus> = {}) {
  return render(
    <TreasuryHeader
      status={status(overrides)}
      selectedDate={selectedDate}
      day={openDay(selectedDate)}
      canClose
      showClosedDay={false}
      showDayPicker={false}
      onSelectDate={() => undefined}
      onCloseDay={() => undefined}
      onRecordCount={() => undefined}
    />,
  );
}

describe("TreasuryHeader close availability", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    auth.history = false;
  });

  it("keeps close disabled for a receptionist until the reception close time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T18:59:00Z"));
    renderHeader();

    expect(screen.getByRole("button", { name: "Close now" })).toBeDisabled();
    expect(screen.getByText("Closing is available from 09:00 PM")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByRole("button", { name: "Close now" })).toBeEnabled();
    expect(screen.queryByText("Closing is available from 09:00 PM")).not.toBeInTheDocument();
  });

  it("keeps close enabled for a receptionist on an earlier day and when close time is unset", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T18:59:00Z"));

    const earlier = renderHeader("2026-11-05");
    expect(screen.getByRole("button", { name: "Close now" })).toBeEnabled();
    expect(screen.queryByText(/Closing is available from/)).not.toBeInTheDocument();
    earlier.unmount();

    renderHeader(status().today, { reception_close_from: null });
    expect(screen.getByRole("button", { name: "Close now" })).toBeEnabled();
    expect(screen.queryByText(/Closing is available from/)).not.toBeInTheDocument();
  });

  it("offers no close on a day that has not started", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T20:00:00Z"));
    auth.history = true;

    // Today was closed early, so new rows go to tomorrow.
    renderHeader("2026-11-07", { current_business_date: "2026-11-07", last_closed_date: "2026-11-06" });

    expect(screen.queryByRole("button", { name: "Close now" })).not.toBeInTheDocument();
  });

  it("shows today's hours and the auto close time only on the days they describe", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T10:00:00Z"));
    auth.history = true;

    const current = renderHeader();
    expect(screen.getByText("09:00 AM - 09:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Closes automatically at 09:30 PM")).toBeInTheDocument();
    current.unmount();

    renderHeader("2026-11-04");
    expect(screen.queryByText("09:00 AM - 09:00 PM")).not.toBeInTheDocument();
    expect(screen.queryByText(/Closes automatically/)).not.toBeInTheDocument();
  });

  it("keeps close enabled for an owner before the reception close time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T18:59:00Z"));
    auth.history = true;
    renderHeader();

    expect(screen.getByRole("button", { name: "Close now" })).toBeEnabled();
    expect(screen.queryByText(/Closing is available from/)).not.toBeInTheDocument();
  });
});
