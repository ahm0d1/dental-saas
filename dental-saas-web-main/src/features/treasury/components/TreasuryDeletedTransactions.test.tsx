import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { TreasuryDeletedTransactions } from "./TreasuryDeletedTransactions";
import { TreasuryDeletedTransaction } from "../types";

function row(overrides: Partial<TreasuryDeletedTransaction> = {}): TreasuryDeletedTransaction {
  return {
    kind: "payment",
    id: "pay-1",
    direction: "in",
    amount: "500.00",
    method: "cash",
    subtype: null,
    occurred_at: "2026-11-06T10:15:00Z",
    description: "Invoice payment",
    user: { id: "u-1", name: "Mona" },
    patient_name: "Ahmed Ali",
    deleted_at: "2026-11-06T10:20:00Z",
    deleted_by: { id: "u-2", name: "Nada" },
    ...overrides,
  };
}

function renderRows(rows: TreasuryDeletedTransaction[]) {
  return render(
    <LocaleProvider>
      <TreasuryDeletedTransactions rows={rows} timezone="Africa/Cairo" />
    </LocaleProvider>,
  );
}

describe("TreasuryDeletedTransactions", () => {
  beforeEach(() => {
    localStorage.setItem("dental_app_locale", "en");
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("renders nothing when there are no deleted entries", () => {
    const { container } = renderRows([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a struck-through amount and who deleted the row", () => {
    renderRows([
      row(),
      row({
        id: "mov-1",
        kind: "movement",
        method: "cash",
        amount: "30.00",
        patient_name: null,
        description: "Past float",
        deleted_at: "2026-11-06T11:00:00Z",
        deleted_by: null,
      }),
    ]);

    expect(screen.getByRole("heading", { name: "Deleted entries" })).toBeInTheDocument();
    expect(screen.getByText(/Payment/)).toBeInTheDocument();
    expect(screen.getByText(/Ahmed Ali/)).toBeInTheDocument();
    const amounts = screen.getAllByTestId("deleted-amount");
    expect(amounts[0]).toHaveClass("line-through");
    expect(amounts[0]).toHaveTextContent(/500\.00/);
    expect(screen.getByText("Deleted by Nada at 12:20 PM")).toBeInTheDocument();
    expect(screen.getByText("Deleted by Unknown at 01:00 PM")).toBeInTheDocument();
  });
});
