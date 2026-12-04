import { describe, expect, it } from "vitest";
import { Invoice } from "@/types";
import {
  canRefundInvoice,
  invoiceOutstanding,
  invoicePaidAmount,
  invoiceRefundState,
  refundableByMethod,
  REFUND_REASON_CODES,
} from "./refundReasons";

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-1",
    tenant_id: "t-1",
    patient_id: "p-1",
    created_by: "u-1",
    total_amount: 100,
    remaining_amount: 0,
    paid_amount: 100,
    status: "paid",
    ...overrides,
  };
}

describe("refund reasons", () => {
  it("keeps Other as the last stable key", () => {
    expect(REFUND_REASON_CODES.at(-1)).toBe("other");
  });

  it("allows a refund only when paid amount is positive and the invoice is open", () => {
    expect(canRefundInvoice(invoice(), "owner")).toBe(true);
    expect(canRefundInvoice(invoice({ paid_amount: 0, remaining_amount: 100, status: "unpaid" }), "owner")).toBe(false);
    expect(canRefundInvoice(invoice({ status: "refunded" }), "owner")).toBe(false);
    expect(canRefundInvoice(invoice(), "receptionist")).toBe(false);
  });

  it("uses net paid from the API when present", () => {
    expect(invoicePaidAmount(invoice({ paid_amount: 100, net_paid_amount: 60, refunded_amount: 40 }))).toBe(60);
    expect(invoicePaidAmount(invoice({ paid_amount: 40, refunded_amount: 100 }))).toBe(0);
  });

  it("uses recorded payments when paid_amount is omitted", () => {
    expect(
      invoicePaidAmount(
        invoice({
          paid_amount: undefined,
          payments: [{ id: "pay-1", invoice_id: "inv-1", amount: 40, method: "cash", received_by: "u-1" }],
        })
      )
    ).toBe(40);
  });

  it("marks collected vs outstanding after a partial refund", () => {
    const partial = invoice({
      paid_amount: 100,
      net_paid: 60,
      refunded_amount: 40,
      remaining_amount: 40,
      status: "partial",
    });
    expect(invoicePaidAmount(partial)).toBe(60);
    expect(invoiceOutstanding(partial)).toBe(40);
    expect(invoiceRefundState(partial)).toBe("partial");
    expect(canRefundInvoice(partial, "owner")).toBe(true);
  });

  it("keeps per-method leftovers in piasters, subtracts refunds, and drops a method at zero", () => {
    expect(
      refundableByMethod(
        [
          { method: "cash", amount: 50 },
          { method: "card", amount: 80 },
          { method: "transfer", amount: "10.10" },
          { method: "other", amount: 0.1 },
        ],
        [
          { method: "cash", amount: 20 },
          { method: "transfer", amount: "10.10" },
          { method: "other", amount: 0.1 },
        ],
      ),
    ).toEqual([
      { method: "cash", piasters: 3000, left: "30.00" },
      { method: "card", piasters: 8000, left: "80.00" },
    ]);

    expect(
      refundableByMethod(
        [
          { method: "cash", amount: 0.1 },
          { method: "cash", amount: 0.2 },
        ],
        [{ method: "cash", amount: 0.3 }],
      ),
    ).toEqual([]);
  });

  it("marks a cash-fully-refunded invoice and hides further refunds until a new payment", () => {
    const full = invoice({
      paid_amount: 80,
      net_paid: 0,
      refunded_amount: 80,
      remaining_amount: 100,
      status: "unpaid",
      refund_state: "full",
    });
    expect(invoicePaidAmount(full)).toBe(0);
    expect(invoiceOutstanding(full)).toBe(100);
    expect(invoiceRefundState(full)).toBe("full");
    expect(canRefundInvoice(full, "owner")).toBe(false);
  });
});
