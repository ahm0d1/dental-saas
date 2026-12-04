import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CreateTreatmentForm } from "@/features/treatments/components/CreateTreatmentForm";
import { pickComboboxOption } from "@/test/pickComboboxOption";

const { mockCreatePatientTreatment, mockListActive } = vi.hoisted(() => ({
  mockCreatePatientTreatment: vi.fn(),
  mockListActive: vi.fn(),
}));

vi.mock("@/features/treatments/utils/invalidateAfterTreatmentChange", () => ({
  invalidateAfterTreatmentChange: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/odontogram/components/ToothSelect", () => ({
  ToothSelect: () => <div data-testid="tooth-select-stub" />,
}));

vi.mock("@/features/treatments/api/treatmentsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/treatments/api/treatmentsApi")>();
  return {
    ...actual,
    patientTreatmentsApi: {
      ...actual.patientTreatmentsApi,
      createPatientTreatment: (...args: unknown[]) => mockCreatePatientTreatment(...args),
    },
    treatmentTemplatesApi: {
      ...actual.treatmentTemplatesApi,
      listActive: (...args: unknown[]) => mockListActive(...args),
    },
  };
});

const roleState: { role: "doctor" | "receptionist" | "owner" } = { role: "doctor" };

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
vi.mock("@/icons", () => ({
  CloseLineIcon: () => <span data-testid="clear-icon" />,
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en",
    formatCurrency: (n: number) => `$${n}`,
  }),
  useRole: () => roleState,
  usePermissions: () => ({
    canChangePrice: roleState.role === "owner" || roleState.role === "doctor",
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("CreateTreatmentForm (patient entry)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    roleState.role = "doctor";
    mockListActive.mockResolvedValue([
      {
        id: "svc-full",
        name_en: "Full mouth scaling",
        name_ar: "تنظيف",
        category: "preventive",
        scope: "full_mouth",
        default_price: 300,
        estimated_duration_minutes: 60,
        is_active: true,
      },
    ]);
    mockCreatePatientTreatment.mockResolvedValue({ id: "t-new" });
  });

  afterEach(() => {
    cleanup();
  });

  it("blocks receptionist without appointment context", async () => {
    roleState.role = "receptionist";
    wrap(<CreateTreatmentForm patientId="patient-1" entryPoint="patient" onSuccess={vi.fn()} />);

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    expect(screen.getByText(/Open this from an appointment/i)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /Select a service/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Save Recommendation/i })).toBeDisabled();
  });

  it("submits full_mouth service without tooth numbers when appointment is present", async () => {
    roleState.role = "receptionist";
    const user = userEvent.setup();
    const onSuccess = vi.fn();

    wrap(
      <CreateTreatmentForm
        patientId="patient-1"
        entryPoint="patient"
        appointmentId="appt-1"
        onSuccess={onSuccess}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Full mouth scaling/i);
    await user.click(screen.getByRole("button", { name: /Save Recommendation/i }));

    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1));
    expect(mockCreatePatientTreatment).toHaveBeenCalledWith("patient-1", {
      service_id: "svc-full",
      tooth_numbers: undefined,
      agreed_price: 300,
      appointment_id: "appt-1",
      scope_detail: null,
    });
    expect(onSuccess).toHaveBeenCalled();
  });
});
