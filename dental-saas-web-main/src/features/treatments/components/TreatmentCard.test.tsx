import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TreatmentCard } from "./TreatmentCard";
import { PatientTreatment } from "@/types";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";

const mockUseRole = vi.fn();
const mockUsePermissions = vi.fn();

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_k: string, fb: string) => fb,
    formatCurrency: (n: number) => String(n),
    formatDateTime: (s: string) => s,
    locale: "en",
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useRole: () => mockUseRole(),
  usePermissions: () => mockUsePermissions(),
}));

function mockRoleAndPermissions(role: string) {
  mockUseRole.mockReturnValue({ role });
  mockUsePermissions.mockReturnValue({
    canChangePrice: role === "owner" || role === "doctor",
  });
}

vi.mock("@/icons", () => ({
  ChevronDownIcon: () => null,
  PlusIcon: () => null,
}));

vi.mock("@/features/treatments/utils/invalidateAfterTreatmentChange", () => ({
  invalidateAfterTreatmentChange: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/treatments/api/treatmentsApi", () => ({
  patientTreatmentsApi: {
    updateTeeth: vi.fn(),
    updateClinicalStatus: vi.fn(),
    deleteTreatment: vi.fn(),
    retreat: vi.fn(),
    createSession: vi.fn(),
    updateTreatment: vi.fn(),
  },
}));

const treatment: PatientTreatment = {
  id: "t-1",
  patient_id: "p-1",
  scope: "tooth",
  agreed_price: 200,
  clinical_status: "in_progress",
  financial_status: "unpaid",
  consent_status: "not_required",
  treatment_type: "original",
  priority: "routine",
  teeth: [{ tooth_number: "16", status: "planned", price: 200 }],
  sessions: [],
};

function renderCard(role: string) {
  mockRoleAndPermissions(role);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TreatmentCard patientId="p-1" treatment={treatment} defaultOpen onRefresh={vi.fn()} showManagementActions />
    </QueryClientProvider>
  );
}

describe("TreatmentCard role UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("hides tooth action buttons for receptionist", () => {
    renderCard("receptionist");
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add session" })).toBeNull();
  });

  it("shows tooth action buttons for doctor", () => {
    renderCard("doctor");
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skip" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add session" })).toBeTruthy();
  });

  it("owner session create omits dentist_id until explicitly selected", async () => {
    const user = userEvent.setup();
    const ownerTreatment: PatientTreatment = {
      ...treatment,
      dentist_id: "owner-user-id",
      doctor_id: "owner-user-id",
    };
    mockRoleAndPermissions("owner");
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.mocked(patientTreatmentsApi.createSession).mockResolvedValue({
      id: "sess-1",
      patient_treatment_id: "t-1",
      session_date: new Date().toISOString(),
      status: "scheduled",
    });

    render(
      <QueryClientProvider client={queryClient}>
        <TreatmentCard
          patientId="p-1"
          treatment={ownerTreatment}
          doctors={[{ id: "doc-1", name: "Dr. Smith" }]}
          defaultOpen
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>
    );

    await user.click(screen.getByRole("button", { name: "Add session" }));
    await user.click(screen.getByRole("button", { name: "Save session" }));

    await waitFor(() => expect(patientTreatmentsApi.createSession).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(patientTreatmentsApi.createSession).mock.calls[0][1];
    expect(payload).not.toHaveProperty("dentist_id");
  });

  const wholeMouth: PatientTreatment = {
    ...treatment,
    id: "t-mouth",
    scope: "full_mouth",
    agreed_price: 300,
    clinical_status: "planned",
    teeth: [],
    sessions: [],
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

  function renderWholeMouth(role: string, status: PatientTreatment["clinical_status"] = "planned") {
    mockRoleAndPermissions(role);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={queryClient}>
        <TreatmentCard
          patientId="p-1"
          treatment={{ ...wholeMouth, clinical_status: status }}
          defaultOpen
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>
    );
  }

  it.each(["owner", "doctor"])("shows Start for %s on a planned whole-mouth treatment", (role) => {
    renderWholeMouth(role);
    expect(screen.getAllByRole("button", { name: "Start" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Whole mouth").length).toBeGreaterThan(0);
    expect(screen.getByRole("spinbutton", { name: "Price" })).toBeTruthy();
  });

  it("shows Done for a whole-mouth treatment in progress", () => {
    renderWholeMouth("doctor", "in_progress");
    expect(screen.getAllByRole("button", { name: "Done" }).length).toBeGreaterThan(0);
  });

  it("shows Reopen and locks price for a completed whole-mouth treatment", () => {
    renderWholeMouth("doctor", "completed");
    expect(screen.getAllByRole("button", { name: "Reopen" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("spinbutton", { name: "Price" })).toBeNull();
    expect(screen.getAllByText("300").length).toBeGreaterThan(0);
  });

  it("hides lifecycle actions for receptionist on a whole-mouth treatment", () => {
    renderWholeMouth("receptionist");
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reopen" })).toBeNull();
  });
});
