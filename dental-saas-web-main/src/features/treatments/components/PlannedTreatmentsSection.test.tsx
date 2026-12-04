import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlannedTreatmentsSection } from "./PlannedTreatmentsSection";
import type { PatientTreatment } from "@/types";

const mockUseRole = vi.fn();
const mockUsePermissions = vi.fn();

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en",
    formatCurrency: (n: number) => String(n),
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useRole: () => mockUseRole(),
  usePermissions: () => mockUsePermissions(),
}));

vi.mock("@/features/treatments/utils/invalidateAfterTreatmentChange", () => ({
  invalidateAfterTreatmentChange: vi.fn().mockResolvedValue(undefined),
}));

const treatment: PatientTreatment = {
  id: "t-mouth",
  patient_id: "p-1",
  scope: "full_mouth",
  agreed_price: 300,
  clinical_status: "planned",
  financial_status: "unpaid",
  consent_status: "not_required",
  treatment_type: "original",
  priority: "routine",
  teeth: [],
  sessions: [{ id: "s-1", patient_treatment_id: "t-mouth", session_date: "2026-10-01", status: "completed" }],
  template: {
    id: "svc-clean",
    name_ar: "تنظيف",
    name_en: "Cleaning",
    category: "preventive",
    scope: "full_mouth",
    default_price: 300,
    estimated_duration_minutes: 45,
    is_active: true,
  },
};

function renderSection(role: string, row: PatientTreatment = treatment) {
  mockUseRole.mockReturnValue({ role });
  mockUsePermissions.mockReturnValue({
    canChangePrice: role === "owner" || role === "doctor",
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <PlannedTreatmentsSection patientId="p-1" title="Planned" treatments={[row]} onRefresh={vi.fn()} />
    </QueryClientProvider>
  );
}

describe("PlannedTreatmentsSection whole-mouth row", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows Start on a planned whole-mouth row for a doctor", () => {
    renderSection("doctor");
    expect(screen.getByText("Cleaning")).toBeTruthy();
    expect(screen.getByText("Whole mouth")).toBeTruthy();
    expect(screen.getByText(/1 visits/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Price" })).toBeTruthy();
  });

  it("shows Done on an in-progress whole-mouth row for a doctor", () => {
    renderSection("doctor", { ...treatment, clinical_status: "in_progress" });
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("shows Reopen on a completed whole-mouth row for a doctor", () => {
    renderSection("doctor", { ...treatment, clinical_status: "completed" });
    expect(screen.getByRole("button", { name: "Reopen" })).toBeTruthy();
  });

  it("hides lifecycle actions from reception", () => {
    renderSection("receptionist");
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.getByText("Whole mouth")).toBeTruthy();
  });

  it("does not show procedure notes on a planned tooth row", () => {
    renderSection("doctor", {
      ...treatment,
      id: "t-tooth",
      scope: "tooth",
      teeth: [{ tooth_number: "16", status: "planned", price: 100 }],
      template: treatment.template
        ? { ...treatment.template, scope: "tooth", name_en: "Filling" }
        : treatment.template,
    });

    expect(screen.getByText("Filling")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ Add note" })).toBeNull();
    expect(screen.queryByText("Notes")).toBeNull();
  });
});
