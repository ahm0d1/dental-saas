import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InvoiceDeleteModal } from "./InvoiceDeleteModal";
import type { InvoiceListItem } from "@/types";
import { en } from "@/lib/i18n/dictionaries/en";

const mockGetInvoice = vi.fn();
const mockDeletePlannedTreatments = vi.fn();
const mockDeleteInvoice = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (key: string, fallback?: string) => {
      const table: Record<string, string> = {
        "treatments.errors.treatmentTotalBelowSettled": en.treatments.errors.treatmentTotalBelowSettled,
        "treatments.errors.treatmentNotPlanned": en.treatments.errors.treatmentNotPlanned,
      };

      return table[key] ?? fallback ?? key;
    },
    formatCurrency: (n: number) => `$${n}`,
  }),
  useToast: () => ({ toast: { success: mockToastSuccess, error: vi.fn() } }),
}));

vi.mock("@/components/ui/modal", () => ({
  Modal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/icons", () => ({
  AlertIcon: () => null,
}));

vi.mock("../api/invoicesApi", () => ({
  invoicesApi: {
    getInvoice: (...args: unknown[]) => mockGetInvoice(...args),
    deletePlannedTreatments: (...args: unknown[]) => mockDeletePlannedTreatments(...args),
    deleteInvoice: (...args: unknown[]) => mockDeleteInvoice(...args),
  },
}));

const invoice: InvoiceListItem = {
  id: "inv-12345678",
  patient_id: "pat-1",
  patient_name: "Sara",
  total_amount: 500,
  remaining_amount: 250,
  status: "partial",
};

describe("InvoiceDeleteModal planned treatments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("lists treatments, deletes planned ones, shows skipped reasons and refund due", async () => {
    mockGetInvoice.mockResolvedValue({
      id: invoice.id,
      items: [
        { id: "i1", patient_treatment_id: "t1", description: "Filling 16" },
        { id: "i2", patient_treatment_id: "t2", description: "Crown 26" },
      ],
    });
    mockDeletePlannedTreatments.mockResolvedValue({
      deleted: ["t1"],
      skipped: [
        { patient_treatment_id: "t2", code: "treatment_total_below_settled" },
        { patient_treatment_id: "t3", code: "treatment_not_planned" },
      ],
      invoice: { id: invoice.id },
      refund_due: "80.00",
    });

    const onSuccess = vi.fn();
    const user = userEvent.setup();

    render(
      <InvoiceDeleteModal isOpen invoice={invoice} onClose={vi.fn()} onSuccess={onSuccess} />,
    );

    await user.click(screen.getByRole("button", { name: "Delete planned treatments" }));

    await waitFor(() => {
      expect(screen.getByText("Filling 16")).toBeInTheDocument();
      expect(screen.getByText("Crown 26")).toBeInTheDocument();
    });

    await user.click(screen.getAllByRole("button", { name: "Delete planned treatments" })[0]);

    await waitFor(() => {
      expect(mockDeletePlannedTreatments).toHaveBeenCalledWith(invoice.id);
      expect(onSuccess).toHaveBeenCalled();
      expect(screen.getByText("Removed 1 planned treatment(s).")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Deleting this treatment would drop the invoice total below what the patient has already paid. Issue a refund first.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/Refund \$80/)).toBeInTheDocument();
      expect(
        screen.getByText(
          "Only treatments that have not started can be deleted. Treatments in progress, skipped or completed cannot be removed.",
        ),
      ).toBeInTheDocument();
    });
  });
});
