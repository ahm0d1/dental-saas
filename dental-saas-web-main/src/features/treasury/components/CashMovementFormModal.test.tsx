import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickComboboxOption } from "@/test/pickComboboxOption";
import { CashMovementFormModal } from "./CashMovementFormModal";

const permissionState = vi.hoisted(() => ({ withdraw: true }));

vi.mock("@/components/ui/modal", () => ({
  Modal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) =>
    isOpen ? <div>{children}</div> : null,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

const cashOut = vi.hoisted(() => ({ check: vi.fn<(amount: string) => Promise<boolean>>(async () => true) }));

vi.mock("@/features/treasury/hooks/useCashOutCheck", () => ({
  useCashOutCheck: () => ({ check: cashOut.check, dialog: null }),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
  useCan: (action?: string) =>
    action === "cashMovement:withdraw" ? permissionState.withdraw : false,
}));

describe("CashMovementFormModal", () => {
  afterEach(() => {
    permissionState.withdraw = true;
    cashOut.check.mockReset();
    cashOut.check.mockResolvedValue(true);
    cleanup();
  });

  it("checks cash going out against the drawer and stops when the warning is cancelled", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    cashOut.check.mockResolvedValue(false);
    render(<CashMovementFormModal isOpen onClose={() => undefined} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("spinbutton", { name: "Amount" }), "900");
    await user.click(screen.getByRole("button", { name: "Save movement" }));

    expect(cashOut.check).toHaveBeenCalledWith("900.00");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not check cash coming in", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CashMovementFormModal isOpen onClose={() => undefined} onSubmit={onSubmit} />);

    await pickComboboxOption(user, "Movement type", "cash_in");
    await user.type(screen.getByRole("spinbutton", { name: "Amount" }), "25");
    await user.type(screen.getByRole("textbox", { name: "Notes" }), "Change");
    await user.click(screen.getByRole("button", { name: "Save movement" }));

    expect(cashOut.check).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });

  it("offers only cash in without cashMovement:withdraw", async () => {
    const user = userEvent.setup();
    permissionState.withdraw = false;
    render(<CashMovementFormModal isOpen onClose={() => undefined} onSubmit={vi.fn()} />);

    const select = screen.getByRole("combobox", { name: "Movement type" });
    expect(select).toHaveTextContent("cash_in");
    await user.click(select);
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: "cash_in" })).toBeInTheDocument();
  });

  it("requires notes for cash in and cash out", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<CashMovementFormModal isOpen onClose={() => undefined} onSubmit={onSubmit} />);

    await pickComboboxOption(user, "Movement type", "cash_in");
    await user.type(screen.getByRole("spinbutton", { name: "Amount" }), "25");
    await user.click(screen.getByRole("button", { name: "Save movement" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Notes are required for cash in and cash out.")).toBeInTheDocument();

    await pickComboboxOption(user, "Movement type", "cash_out");
    await user.click(screen.getByRole("button", { name: "Save movement" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps only digits and two decimals while typing and sends a two-decimal amount", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CashMovementFormModal isOpen onClose={() => undefined} onSubmit={onSubmit} />);

    const amount = screen.getByRole("spinbutton", { name: "Amount" });
    await user.type(amount, "abc");
    expect(amount).toHaveValue(null);

    await user.type(amount, "1a0.0-05");
    expect(amount).toHaveValue(10);

    await user.clear(amount);
    await user.type(amount, "1.5");
    await user.click(screen.getByRole("button", { name: "Save movement" }));

    expect(onSubmit).toHaveBeenCalledWith({
      type: "owner_withdrawal",
      amount: "1.50",
      notes: undefined,
    }, expect.any(String));
  });
});
