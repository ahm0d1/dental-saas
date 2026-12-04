import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Invoice } from "@/types";
import { pickComboboxOption } from "@/test/pickComboboxOption";
import { RefundFormModal } from "./RefundFormModal";

const createRefund = vi.fn();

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
    formatCurrency: (n: number) => `$${n}`,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useEnumLabels: () => ({
    getOptions: (_type: string, values: string[]) => values.map((value) => ({ value, label: value })),
    getLabel: (_type: string, value: string) => value,
  }),
}));

vi.mock("../api/refundsApi", () => ({
  refundsApi: {
    createRefund: (...args: unknown[]) => createRefund(...args),
  },
}));

const invoice: Invoice = {
  id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  tenant_id: "t-1",
  patient_id: "p-1",
  created_by: "u-1",
  total_amount: 100,
  remaining_amount: 20,
  paid_amount: 80,
  net_paid: 80,
  status: "partial",
  patient: { id: "p-1", full_name: "Sara Ali", phone: "0500000000" },
  payments: [{ id: "pay-1", invoice_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", amount: 80, method: "cash", received_by: "u-1" }],
  items: [{
    id: "item-1",
    invoice_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    description: "Cleaning",
    price: 80,
    quantity: 1,
    subtotal: 80,
  }],
};

describe("RefundFormModal", () => {
  afterEach(() => {
    cleanup();
    createRefund.mockReset();
  });

  it("keeps confirm disabled until a reason is selected and only shows the note for Other", async () => {
    const user = userEvent.setup();
    render(
      <RefundFormModal isOpen onClose={() => undefined} invoice={invoice} onSuccess={() => undefined} mode="partial" />
    );

    const confirm = screen.getByRole("button", { name: "Confirm partial refund" });
    expect(confirm).toBeDisabled();
    expect(screen.queryByLabelText("Please specify")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Invoice item")).not.toBeInTheDocument();

    const amount = screen.getByRole("spinbutton", { name: "Refund amount" });
    await user.clear(amount);
    await user.type(amount, "25");

    await pickComboboxOption(user, "Reason", "other");
    const note = screen.getByRole("textbox", { name: "Please specify" });
    expect(note).toBeInTheDocument();
    expect(confirm).toBeDisabled();

    await user.type(note, "Typed at reception");
    expect(confirm).toBeEnabled();

    await pickComboboxOption(user, "Reason", "duplicate_payment");
    expect(screen.queryByRole("textbox", { name: "Please specify" })).not.toBeInTheDocument();
  });

  it("submits a partial refund with reason_code and no invoice item", async () => {
    const user = userEvent.setup();
    createRefund.mockResolvedValue({});
    render(
      <RefundFormModal isOpen onClose={() => undefined} invoice={invoice} onSuccess={() => undefined} mode="partial" />
    );

    const amount = screen.getByRole("spinbutton", { name: "Refund amount" });
    await user.clear(amount);
    await user.type(amount, "25");
    await pickComboboxOption(user, "Reason", "duplicate_payment");
    await user.click(screen.getByRole("button", { name: "Confirm partial refund" }));

    expect(createRefund).toHaveBeenCalledWith(invoice.id, expect.objectContaining({
      type: "partial",
      amount: 25,
      reason_code: "duplicate_payment",
      method: "cash",
    }), expect.any(String));
    expect(createRefund.mock.calls[0][1]).not.toHaveProperty("invoice_item_id");
    expect(createRefund.mock.calls[0][1]).not.toHaveProperty("reason");
  });

  it("submits a full refund with only reason and method", async () => {
    const user = userEvent.setup();
    createRefund.mockResolvedValue({});
    render(
      <RefundFormModal isOpen onClose={() => undefined} invoice={invoice} onSuccess={() => undefined} mode="full" />
    );

    expect(screen.queryByLabelText("Refund amount")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Original payment (optional)")).not.toBeInTheDocument();
    expect(screen.getAllByText("$80").length).toBeGreaterThan(0);

    await pickComboboxOption(user, "Reason", "incorrect_payment");
    await user.click(screen.getByRole("button", { name: "Confirm full refund" }));

    expect(createRefund).toHaveBeenCalledWith(invoice.id, expect.objectContaining({
      type: "full",
      reason_code: "incorrect_payment",
      method: "cash",
    }), expect.any(String));
    expect(createRefund.mock.calls[0][1]).not.toHaveProperty("amount");
    expect(createRefund.mock.calls[0][1]).toHaveProperty("method", "cash");
    expect(
      screen.queryByText("This invoice was paid more than one way. Refund each method separately."),
    ).not.toBeInTheDocument();
  });

  it("limits methods to what is left and disables a full refund across two methods", async () => {
    const user = userEvent.setup();
    const split: Invoice = {
      ...invoice,
      paid_amount: 130,
      net_paid: 110,
      payments: [
        { id: "pay-cash", invoice_id: invoice.id, amount: 50, method: "cash", received_by: "u-1" },
        { id: "pay-card", invoice_id: invoice.id, amount: 80, method: "card", received_by: "u-1" },
      ],
      refunds: [
        {
          id: "ref-1",
          invoice_id: invoice.id,
          amount: 20,
          reason_code: "duplicate_payment",
          method: "cash",
          refunded_by: "u-1",
          refunded_at: "2026-11-01T00:00:00.000Z",
        },
      ],
    };

    const { unmount } = render(
      <RefundFormModal isOpen onClose={() => undefined} invoice={split} onSuccess={() => undefined} mode="partial" />
    );

    const method = screen.getByRole("combobox", { name: "Refund method" });
    await user.click(method);
    expect(screen.getByRole("option", { name: "cash — up to 30.00" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "card — up to 80.00" })).toBeInTheDocument();
    expect(method).toHaveTextContent("card — up to 80.00");

    const amount = screen.getByRole("spinbutton", { name: "Refund amount" });
    expect(amount).toHaveAttribute("max", "80");
    expect(screen.getByText("Up to 80.00 by this method.")).toBeInTheDocument();

    await user.click(screen.getByRole("option", { name: "cash — up to 30.00" }));
    expect(amount).toHaveAttribute("max", "30");
    expect(screen.getByText("Up to 30.00 by this method.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm full refund" })).not.toBeInTheDocument();

    unmount();

    render(
      <RefundFormModal isOpen onClose={() => undefined} invoice={split} onSuccess={() => undefined} mode="full" />
    );
    expect(
      screen.getByText("This invoice was paid more than one way. Refund each method separately."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm full refund" })).toBeDisabled();
  });
});
