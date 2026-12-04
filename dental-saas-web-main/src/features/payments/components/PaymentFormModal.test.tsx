import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Invoice } from "@/types";
import { PaymentFormModal } from "./PaymentFormModal";

const { useCanMock } = vi.hoisted(() => ({ useCanMock: vi.fn(() => false) }));

vi.mock("@/components/ui/modal", () => ({
  Modal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) =>
    isOpen ? <div>{children}</div> : null,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    formatCurrency: (value: number) => String(value),
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useCan: () => useCanMock(),
  useEnumLabels: () => ({
    getOptions: (_type: string, values: readonly string[]) =>
      values.map((value) => ({ value, label: value })),
    getLabel: (_type: string, value: string) => value,
  }),
}));

const invoice = { id: "inv-12345678", remaining_amount: 100 } as Invoice;

async function methodValues(): Promise<Array<string | null>> {
  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: "Payment Method" }));
  return screen.getAllByRole("option").map((option) => option.getAttribute("data-value"));
}

describe("PaymentFormModal payment methods", () => {
  afterEach(() => {
    cleanup();
  });

  it("does not offer other when recording a new payment", async () => {
    render(<PaymentFormModal isOpen onClose={() => undefined} onSuccess={() => undefined} invoice={invoice} />);

    expect(screen.getByRole("combobox", { name: "Payment Method" })).toHaveTextContent("cash");
    expect(await methodValues()).toEqual(["cash", "card", "instapay", "wallet", "transfer"]);
  });

  it("keeps other available when the payment being edited is already other", async () => {
    render(
      <PaymentFormModal
        isOpen
        onClose={() => undefined}
        onSuccess={() => undefined}
        invoice={invoice}
        payment={{ method: "other" }}
      />,
    );

    expect(screen.getByRole("combobox", { name: "Payment Method" })).toHaveTextContent("other");
    expect(await methodValues()).toEqual(["cash", "card", "instapay", "wallet", "transfer", "other"]);
  });

  it("does not offer other when editing a payment that uses another method", async () => {
    render(
      <PaymentFormModal
        isOpen
        onClose={() => undefined}
        onSuccess={() => undefined}
        invoice={invoice}
        payment={{ method: "card" }}
      />,
    );

    expect(screen.getByRole("combobox", { name: "Payment Method" })).toHaveTextContent("card");
    expect(await methodValues()).not.toContain("other");
  });
});

describe("PaymentFormModal deduct", () => {
  afterEach(() => {
    cleanup();
    useCanMock.mockReturnValue(false);
  });

  function renderWithDeduct() {
    useCanMock.mockReturnValue(true);
    render(<PaymentFormModal isOpen onClose={() => undefined} onSuccess={() => undefined} invoice={invoice} />);
  }

  function amountInput() {
    return screen.getByRole("textbox", { name: "Payment Amount" });
  }

  function deductInput() {
    return screen.getByRole("textbox", { name: "Deduct amount" });
  }

  it("hides the deduct fields without the permission", () => {
    render(<PaymentFormModal isOpen onClose={() => undefined} onSuccess={() => undefined} invoice={invoice} />);

    expect(screen.queryByRole("textbox", { name: "Deduct amount" })).not.toBeInTheDocument();
  });

  it("lowers the prefilled amount when a deduct is entered", () => {
    renderWithDeduct();

    fireEvent.change(deductInput(), { target: { value: "30" } });

    expect(amountInput()).toHaveValue("70");
    expect(screen.getByTestId("payment-remaining-after")).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: "Confirm Payment" })).toBeEnabled();
  });

  it("keeps an amount the user typed and flags it when it no longer fits", () => {
    renderWithDeduct();

    fireEvent.change(amountInput(), { target: { value: "90" } });
    fireEvent.change(deductInput(), { target: { value: "30" } });

    expect(amountInput()).toHaveValue("90");
    expect(screen.getByText("The most you can enter is 70.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Payment" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Pay the rest (70)" }));
    expect(amountInput()).toHaveValue("70");
    expect(screen.getByRole("button", { name: "Confirm Payment" })).toBeEnabled();
  });

  it("caps the deduct at the remaining balance and switches to a deduct-only confirm", () => {
    renderWithDeduct();

    fireEvent.change(deductInput(), { target: { value: "150" } });

    expect(deductInput()).toHaveValue("100");
    expect(amountInput()).toHaveValue("0");
    expect(screen.getByRole("button", { name: "Confirm Deduct" })).toBeEnabled();
  });

  it("restores the full amount when the deduct is cleared", () => {
    renderWithDeduct();

    fireEvent.change(deductInput(), { target: { value: "30" } });
    fireEvent.change(deductInput(), { target: { value: "" } });

    expect(amountInput()).toHaveValue("100");
  });
});
