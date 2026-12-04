import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { TreasuryByPerson } from "./TreasuryByPerson";
import { MethodAmounts, TreasuryUserTotals } from "../types";

const zero: MethodAmounts = {
  cash: "0.00",
  card: "0.00",
  instapay: "0.00",
  wallet: "0.00",
  transfer: "0.00",
  other: "0.00",
};

function row(payments: Partial<MethodAmounts>, name = "Mona"): TreasuryUserTotals {
  return {
    user: { id: name, name },
    payments: { ...zero, ...payments },
    deductions: "0.00",
    refunds: zero,
    expenses: zero,
    movements_in: "0.00",
    movements_out: "0.00",
    cash_net: "0.00",
  };
}

function renderTable(rows: TreasuryUserTotals[]) {
  return render(
    <LocaleProvider>
      <TreasuryByPerson rows={rows} />
    </LocaleProvider>,
  );
}

describe("TreasuryByPerson payment methods", () => {
  beforeEach(() => {
    localStorage.setItem("dental_app_locale", "en");
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("shows InstaPay and wallet columns and hides other when every row is zero", () => {
    const older = row({ cash: "10.00" });
    older.payments = { cash: "10.00", card: "0.00", transfer: "0.00" } as MethodAmounts;

    renderTable([older, row({})]);

    expect(screen.getByRole("columnheader", { name: "InstaPay" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Mobile wallet" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Other" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("cell", { name: /0\.00/ }).length).toBeGreaterThan(0);
  });

  it("keeps the other column when any row still has an other amount", () => {
    renderTable([row({ other: "5.00" })]);

    expect(screen.getByRole("columnheader", { name: "Other" })).toBeInTheDocument();
  });
});
