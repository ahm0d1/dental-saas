import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { pickComboboxOption } from "@/test/pickComboboxOption";
import { ExpenseFormModal } from "./ExpenseFormModal";

const createExpense = vi.fn();

vi.mock("@/components/ui/modal", () => ({
  Modal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) =>
    isOpen ? <div>{children}</div> : null,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/features/treasury/hooks/useCashOutCheck", () => ({
  useCashOutCheck: () => ({ check: async () => true, dialog: null }),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useEnumLabels: () => ({
    getOptions: (_type: string, values: readonly string[]) =>
      values.map((value) => ({ value, label: value })),
    getLabel: (_type: string, value: string) => value,
  }),
}));

vi.mock("../api/expenseApi", () => ({
  expenseApi: {
    createExpense: (...args: unknown[]) => createExpense(...args),
  },
}));

function Host() {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open again
      </button>
      <ExpenseFormModal isOpen={isOpen} onClose={() => setIsOpen(false)} onSuccess={() => undefined} />
    </>
  );
}

describe("ExpenseFormModal", () => {
  afterEach(() => {
    cleanup();
    createExpense.mockReset();
  });

  it("submits the selected payment method and defaults to cash", async () => {
    const user = userEvent.setup();
    createExpense.mockResolvedValue({});
    render(<ExpenseFormModal isOpen onClose={() => undefined} onSuccess={() => undefined} />);

    const method = screen.getByRole("combobox", { name: "Payment Method" });
    expect(method).toHaveTextContent("cash");
    await user.click(method);
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("data-value"))).toEqual([
      "cash",
      "card",
      "instapay",
      "wallet",
      "transfer",
    ]);
    await user.keyboard("{Escape}");

    await user.type(screen.getByPlaceholderText("0"), "25");
    await user.click(screen.getByRole("button", { name: "Save Expense" }));

    expect(createExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        category: "electricity",
        amount: 25,
        method: "cash",
      }),
      expect.any(String),
    );
  });

  it("reuses the idempotency key after an error and mints a new one when reopened", async () => {
    const user = userEvent.setup();
    createExpense.mockRejectedValue(new ApiError("Could not save.", 500));
    render(<Host />);

    await user.type(screen.getByPlaceholderText("0"), "25");
    await user.click(screen.getByRole("button", { name: "Save Expense" }));
    await user.click(screen.getByRole("button", { name: "Save Expense" }));

    const firstKey = createExpense.mock.calls[0][1];
    expect(firstKey).toEqual(expect.any(String));
    expect(createExpense.mock.calls[1][1]).toBe(firstKey);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Open again" }));
    await user.type(screen.getByPlaceholderText("0"), "10");
    await user.click(screen.getByRole("button", { name: "Save Expense" }));

    expect(createExpense.mock.calls[2][1]).toEqual(expect.any(String));
    expect(createExpense.mock.calls[2][1]).not.toBe(firstKey);
  });

  it("resets the payment method to cash after close and reopen", async () => {
    const user = userEvent.setup();
    render(<Host />);

    expect(screen.getByRole("combobox", { name: "Payment Method" })).toHaveTextContent("cash");
    await pickComboboxOption(user, "Payment Method", "card");
    expect(screen.getByRole("combobox", { name: "Payment Method" })).toHaveTextContent("card");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("combobox", { name: "Payment Method" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open again" }));
    expect(screen.getByRole("combobox", { name: "Payment Method" })).toHaveTextContent("cash");
  });
});
