import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TreatmentHistoryTable } from "./TreatmentHistoryTable";
import type { PatientTreatment } from "@/types";

const mockUseRole = vi.fn();

const localeMock = {
  t: (_key: string, fallback: string) => fallback,
  locale: "en" as const,
  formatCurrency: (n: number) => String(n),
  formatDate: (s: string) => s,
};

vi.mock("@/context/LocaleContext", () => ({
  useLocale: () => localeMock,
}));

vi.mock("@/hooks", () => ({
  useLocale: () => localeMock,
  usePermissions: () => ({ canChangePrice: true }),
  useRole: () => mockUseRole(),
}));

vi.mock("@/features/treatments/utils/invalidateAfterTreatmentChange", () => ({
  invalidateAfterTreatmentChange: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/treatments/api/treatmentsApi", () => ({
  patientTreatmentsApi: {
    updateClinicalStatus: vi.fn(),
    updateTreatment: vi.fn(),
  },
}));

function wholeMouthTreatment(
  id: string,
  clinical_status: PatientTreatment["clinical_status"]
): PatientTreatment {
  return {
    id,
    patient_id: "p-1",
    scope: "full_mouth",
    agreed_price: 250,
    clinical_status,
    financial_status: "unpaid",
    consent_status: "not_required",
    treatment_type: "original",
    priority: "routine",
    completed_at: clinical_status === "completed" ? "2026-10-01T00:00:00Z" : null,
    template: {
      id: "svc-clean",
      name_ar: "تنظيف",
      name_en: "Cleaning",
      category: "preventive",
      scope: "full_mouth",
      default_price: 250,
      estimated_duration_minutes: 45,
      is_active: true,
    },
  };
}

function renderTable(treatments: PatientTreatment[], role: string) {
  mockUseRole.mockReturnValue({ role });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TreatmentHistoryTable teethByNumber={{}} patientTreatments={treatments} />
    </QueryClientProvider>
  );
}

describe("TreatmentHistoryTable whole-mouth lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it.each(["planned", "in_progress", "completed"] as const)(
    "renders a %s full-mouth row as read-only text for a doctor",
    (clinical_status) => {
      renderTable([wholeMouthTreatment("mouth-1", clinical_status)], "doctor");
      expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Reopen" })).toBeNull();
      expect(screen.queryByRole("spinbutton", { name: "Price" })).toBeNull();
      expect(screen.getByText("250")).toBeTruthy();
      expect(screen.getByText("Whole mouth")).toBeTruthy();
    }
  );

  it("hides lifecycle actions for receptionist", () => {
    renderTable([wholeMouthTreatment("mouth-1", "planned")], "receptionist");
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reopen" })).toBeNull();
  });
});
