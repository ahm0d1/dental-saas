import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { InvoiceDetailView } from "./InvoiceDetailView";
import type { Invoice } from "@/types";

const mockGetInvoice = vi.fn();

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    formatCurrency: (n: number) => `$${n}`,
    formatDate: (s: string) => s,
    formatDateTime: (s: string) => s,
    locale: "en",
  }),
  useEnumLabels: () => ({ getLabel: (_g: string, v: string) => v }),
  usePermissions: () => ({ canDeleteInvoice: false }),
  useAuth: () => ({ user: { role: "owner", permissions: [] } }),
}));

vi.mock("@/components/auth/RoleGate", () => ({
  RoleGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/icons", () => ({
  CalenderIcon: () => null,
  DocsIcon: () => null,
  TrashBinIcon: () => null,
  UserIcon: () => null,
}));

vi.mock("./InvoiceDeleteModal", () => ({ InvoiceDeleteModal: () => null }));
vi.mock("@/features/payments/components/PaymentFormModal", () => ({ PaymentFormModal: () => null }));
vi.mock("@/features/refunds/components/RefundFormModal", () => ({ RefundFormModal: () => null }));
vi.mock("@/features/refunds/components/InvoiceRefundDetails", () => ({ InvoiceRefundDetails: () => null }));

vi.mock("../api/invoicesApi", () => ({
  invoicesApi: {
    getInvoice: (...args: unknown[]) => mockGetInvoice(...args),
  },
}));

function baseInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-1",
    tenant_id: "tenant-1",
    patient_id: "pat-1",
    created_by: "user-1",
    total_amount: 100,
    remaining_amount: 100,
    status: "unpaid",
    items: [],
    payments: [],
    ...overrides,
  } as Invoice;
}

describe("InvoiceDetailView visit-fee lines", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows Visit fee badge when item has appointment_id and not for other lines", async () => {
    mockGetInvoice.mockResolvedValue(
      baseInvoice({
        items: [
          {
            id: "item-visit",
            invoice_id: "inv-1",
            appointment_id: "appt-1",
            description: "Exam consultation",
            price: 100,
            quantity: 1,
            subtotal: 100,
          },
          {
            id: "item-manual",
            invoice_id: "inv-1",
            description: null,
            price: 50,
            quantity: 1,
            subtotal: 50,
          },
        ],
        total_amount: 150,
        remaining_amount: 150,
      })
    );

    render(<InvoiceDetailView invoiceId="inv-1" />);

    await waitFor(() => {
      expect(screen.getByText("Exam consultation")).toBeTruthy();
    });

    expect(screen.getByText("Visit fee")).toBeTruthy();
    expect(screen.getByText("Custom amount")).toBeTruthy();
    expect(screen.queryAllByText("Visit fee")).toHaveLength(1);
  });

  it("renders visit-only invoice in line items breakdown", async () => {
    mockGetInvoice.mockResolvedValue(
      baseInvoice({
        items: [
          {
            id: "item-visit",
            invoice_id: "inv-1",
            appointment_id: "appt-1",
            description: "Check-up",
            price: 80,
            quantity: 1,
            subtotal: 80,
          },
        ],
        total_amount: 80,
        remaining_amount: 80,
      })
    );

    render(<InvoiceDetailView invoiceId="inv-1" />);

    await waitFor(() => {
      expect(screen.getByText("Services & Treatments Breakdown")).toBeTruthy();
    });

    expect(screen.queryByText("Treatment Summary")).toBeNull();
    expect(screen.getByText("Check-up")).toBeTruthy();
  });
});

describe("InvoiceDetailView refund due alert", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows refund due alert when has_refund_due is true", async () => {
    mockGetInvoice.mockResolvedValue(
      baseInvoice({
        has_refund_due: true,
        refund_due: 80,
        remaining_amount: 0,
        status: "partial",
      })
    );

    render(<InvoiceDetailView invoiceId="inv-1" />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });

    expect(screen.getByText("Refund due")).toBeTruthy();
    expect(screen.getByText(/Refund \$80 to the patient\./)).toBeTruthy();
  });

  it("does not show refund due alert when has_refund_due is false or undefined", async () => {
    mockGetInvoice.mockResolvedValue(
      baseInvoice({
        has_refund_due: false,
        refund_due: 0,
      })
    );

    render(<InvoiceDetailView invoiceId="inv-1" />);

    await waitFor(() => {
      expect(screen.getByText("Total Amount")).toBeTruthy();
    });

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Refund due")).toBeNull();
  });
});
