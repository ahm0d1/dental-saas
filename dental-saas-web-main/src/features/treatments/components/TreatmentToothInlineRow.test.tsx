import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TreatmentToothInlineRow } from "./TreatmentToothInlineRow";
import { ApiError } from "@/lib/api";

const mockUpdateTeeth = vi.fn();

vi.mock("@/features/treatments/utils/invalidateAfterTreatmentChange", () => ({
  invalidateAfterTreatmentChange: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/treatments/api/treatmentsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/treatments/api/treatmentsApi")>();
  return {
    ...actual,
    patientTreatmentsApi: {
      ...actual.patientTreatmentsApi,
      updateTeeth: (...args: unknown[]) => mockUpdateTeeth(...args),
    },
  };
});

const roleState: { role: "doctor" | "receptionist" } = { role: "doctor" };

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    formatCurrency: (n: number) => `$${n}`,
    formatDate: (s: string) => s,
  }),
  useRole: () => roleState,
  usePermissions: () => ({
    canChangePrice: roleState.role === "doctor",
  }),
}));

function renderRow(status: "planned" | "done" = "planned", invoiceStatus?: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TreatmentToothInlineRow
        patientId="patient-1"
        treatmentId="t-1"
        toothNumber="16"
        serviceLabel="Filling"
        status={status}
        price={100}
        invoiceStatus={invoiceStatus}
      />
    </QueryClientProvider>
  );
}

describe("TreatmentToothInlineRow price editing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    roleState.role = "doctor";
    mockUpdateTeeth.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
  });

  it("shows a Reprice button for a planned tooth when the user can change prices", () => {
    renderRow("planned");
    expect(screen.getByRole("button", { name: "Reprice" })).toBeTruthy();
    expect(screen.queryByRole("spinbutton", { name: "Price" })).toBeNull();
  });

  it("hides Reprice when the linked invoice is fully refunded", () => {
    renderRow("planned", "refunded");
    expect(screen.queryByRole("button", { name: "Reprice" })).toBeNull();
    expect(screen.getByText("$100")).toBeTruthy();
  });

  it("keeps Reprice enabled when the linked invoice is only partially paid", () => {
    renderRow("planned", "partial");
    expect(screen.getByRole("button", { name: "Reprice" })).toBeEnabled();
  });

  it("disables Reprice when the linked invoice is fully paid", () => {
    renderRow("planned", "paid");
    const button = screen.getByRole("button", { name: "Reprice" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute(
      "title",
      "Cannot change treatment pricing while its invoice is fully paid.",
    );
  });

  it("shows read-only price for a done tooth or without permission", () => {
    renderRow("done");
    expect(screen.queryByRole("spinbutton", { name: "Price" })).toBeNull();
    expect(screen.getByText("$100")).toBeTruthy();

    cleanup();
    roleState.role = "receptionist";
    renderRow("planned");
    expect(screen.queryByRole("spinbutton", { name: "Price" })).toBeNull();
    expect(screen.getByText("$100")).toBeTruthy();
  });

  it("calls updateTeeth with the new price when Save price is clicked", async () => {
    const user = userEvent.setup();
    renderRow("planned");

    await user.click(screen.getByRole("button", { name: "Reprice" }));
    const input = screen.getByRole("spinbutton", { name: "Price" });
    await user.clear(input);
    await user.type(input, "150");
    await user.click(screen.getByRole("button", { name: "Save price" }));

    await waitFor(() => {
      expect(mockUpdateTeeth).toHaveBeenCalledWith("t-1", [{ tooth_number: "16", price: 150 }]);
    });
  });

  it("shows the backend error on 422 and restores the previous value", async () => {
    mockUpdateTeeth.mockRejectedValueOnce(new ApiError("Refund payments first", 422));
    const user = userEvent.setup();
    renderRow("planned");

    await user.click(screen.getByRole("button", { name: "Reprice" }));
    const input = screen.getByRole("spinbutton", { name: "Price" });
    await user.clear(input);
    await user.type(input, "150");
    await user.click(screen.getByRole("button", { name: "Save price" }));

    await waitFor(() => {
      expect(screen.getByText("Refund payments first")).toBeTruthy();
    });
    expect(input).toHaveValue(100);
  });
});
