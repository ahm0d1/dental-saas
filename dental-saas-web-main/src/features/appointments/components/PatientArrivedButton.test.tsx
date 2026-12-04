import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PatientArrivedButton } from "./PatientArrivedButton";
import { Appointment } from "@/types";

const mockUpdateStatus = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("../api/appointmentsApi", () => ({
  appointmentsApi: {
    updateAppointmentStatus: (...args: unknown[]) => mockUpdateStatus(...args),
  },
}));

vi.mock("../utils/invalidateAfterCheckIn", () => ({
  invalidateAfterCheckIn: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./CheckInDoctorPicker", () => ({
  CheckInDoctorPicker: () => null,
}));

vi.mock("@/components/common/ToothSpinner", () => ({
  default: () => null,
}));

vi.mock("@/hooks", () => ({
  useAuth: () => ({
    user: { id: "rec-1", role: "receptionist" as const },
  }),
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
  useToast: () => ({
    toast: {
      success: mockToastSuccess,
      error: mockToastError,
    },
  }),
}));

const baseAppointment: Appointment = {
  id: "appt-1",
  patient_id: "patient-1",
  doctor_id: "doc-1",
  scheduled_at: "2026-10-07T10:00:00.000Z",
  duration_minutes: 30,
  status: "scheduled",
  created_by: "user-1",
  created_at: "2026-10-07T08:00:00.000Z",
  doctor: { id: "doc-1", name: "Dr. Smith" },
};

function renderButton(appointment: Appointment = baseAppointment) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <PatientArrivedButton appointment={appointment} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
  mockUpdateStatus.mockResolvedValue({});
});

describe("PatientArrivedButton", () => {
  it("one-click check-in sends status only without doctor_id", async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "Patient arrived" }));

    await waitFor(() => {
      expect(mockUpdateStatus).toHaveBeenCalledWith("appt-1", { status: "checked_in" });
    });
  });

  it("exposes check in with another doctor menu item", async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole("button", { name: "More check-in options" }));
    expect(
      screen.getByRole("menuitem", { name: "Check in with another doctor…" }),
    ).toBeInTheDocument();
  });
});
