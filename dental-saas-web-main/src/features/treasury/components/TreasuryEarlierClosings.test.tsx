import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { TreasuryEarlierClosings } from "./TreasuryEarlierClosings";
import { TreasuryEarlierClosing } from "../types";

function closing(overrides: Partial<TreasuryEarlierClosing> = {}): TreasuryEarlierClosing {
  return {
    opening_cash: "1500.00",
    expected_cash: "3150.00",
    auto_closed: false,
    closed_by: { id: "u-1", name: "Mona" },
    closed_at: "2026-11-06T16:00:00Z",
    counted_cash: "3100.00",
    difference: "-50.00",
    notes: "Short 50",
    counted_by: { id: "u-1", name: "Mona" },
    counted_at: "2026-11-06T16:05:00Z",
    reviewed_by: { id: "u-2", name: "Nada" },
    reviewed_at: "2026-11-06T16:10:00Z",
    review_note: "Accepted",
    reopened_by: { id: "u-1", name: "Mona" },
    reopened_at: "2026-11-06T17:00:00Z",
    ...overrides,
  };
}

function renderClosings(closings: TreasuryEarlierClosing[]) {
  return render(
    <LocaleProvider>
      <TreasuryEarlierClosings closings={closings} timezone="Africa/Cairo" />
    </LocaleProvider>,
  );
}

describe("TreasuryEarlierClosings", () => {
  beforeEach(() => {
    localStorage.setItem("dental_app_locale", "en");
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("renders nothing when there are no earlier closings", () => {
    const { container } = renderClosings([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the earlier count, a negative difference, and who reopened the day", () => {
    renderClosings([
      closing(),
      closing({
        closed_at: "2026-11-06T12:00:00Z",
        expected_cash: "800.00",
        auto_closed: true,
        closed_by: null,
        counted_cash: null,
        difference: null,
        notes: null,
        counted_by: null,
        counted_at: null,
        reviewed_by: null,
        reviewed_at: null,
        review_note: null,
        reopened_by: null,
        reopened_at: "2026-11-06T13:00:00Z",
      }),
    ]);

    expect(screen.getByRole("heading", { name: "Earlier closings of this day" })).toBeInTheDocument();
    expect(screen.getByText(/3,150\.00/)).toBeInTheDocument();
    expect(screen.getByText(/3,100\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Not counted/)).toBeInTheDocument();
    const difference = screen.getAllByTestId("earlier-closing-difference")[0];
    expect(difference).toHaveClass("text-rose-600");
    expect(difference).toHaveTextContent(/50\.00/);
    expect(screen.getByText("Closed by Mona")).toBeInTheDocument();
    expect(screen.getByText("Closed automatically")).toBeInTheDocument();
    expect(screen.getByText("Counted by Mona at 06:05 PM")).toBeInTheDocument();
    expect(screen.getByText(/Short 50/)).toBeInTheDocument();
    expect(screen.getByText("Reviewed by Nada at 06:10 PM")).toBeInTheDocument();
    expect(screen.getByText("Accepted")).toBeInTheDocument();
    expect(screen.getByText("Reopened by Mona at 07:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Reopened by Unknown at 03:00 PM")).toBeInTheDocument();
  });
});
