import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CheckInDoctorDialog } from "./CheckInDoctorDialog";
import { Appointment } from "@/types";

const mockUpdateStatus = vi.fn();
const mockGetAvailability = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("../api/appointmentsApi", () => ({
  appointmentsApi: {
    updateAppointmentStatus: (...args: unknown[]) => mockUpdateStatus(...args),
  },
}));

vi.mock("@/components/common/ToothSpinner", () => ({
  default: () => null,
}));

vi.mock("../utils/invalidateAfterCheckIn", () => ({
  invalidateAfterCheckIn: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/doctors/hooks/useDoctorAvailability", () => ({
  useDoctorAvailability: () => mockGetAvailability(),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en" as const,
  }),
  useToast: () => ({
    toast: {
      error: mockToastError,
      success: mockToastSuccess,
    },
  }),
}));

function renderDialog(
  appointment: Appointment,
  mode: "check_in" | "reassign" = "check_in",
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <CheckInDoctorDialog
        isOpen
        appointment={appointment}
        mode={mode}
        onClose={() => undefined}
      />
    </QueryClientProvider>,
  );
}

const baseAppointment: Appointment = {
  id: "appt-1",
  patient_id: "patient-1",
  doctor_id: "doc-booked",
  scheduled_at: "2026-10-07T10:00:00.000Z",
  duration_minutes: 30,
  status: "scheduled",
  created_by: "user-1",
  created_at: "2026-10-07T08:00:00.000Z",
  patient: { id: "patient-1", name: "Sam Patient" },
};

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAvailability.mockReturnValue({
    data: [
      {
        id: "doc-booked",
        name: "Booked Doctor",
        state: "busy",
        waiting_count: 1,
        in_visit: false,
        next_booking_at: null,
        works_today: true,
      },
      {
        id: "doc-alt",
        name: "Alt Doctor",
        state: "free",
        waiting_count: 0,
        in_visit: false,
        next_booking_at: null,
        works_today: true,
      },
    ],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    isFetching: false,
  });
  mockUpdateStatus.mockResolvedValue({});
});

describe("CheckInDoctorDialog", () => {
  it("disables confirm when booked doctor is not in availability list", () => {
    mockGetAvailability.mockReturnValue({
      data: [
        {
          id: "doc-alt",
          name: "Alt Doctor",
          state: "free",
          waiting_count: 0,
          in_visit: false,
          next_booking_at: null,
          works_today: true,
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      isFetching: false,
    });

    renderDialog(baseAppointment);
    expect(screen.getByRole("button", { name: "Confirm check-in" })).toBeDisabled();
  });

  it("sends doctor_id only when selection changes", async () => {
    const user = userEvent.setup();
    renderDialog(baseAppointment);

    await user.click(screen.getAllByRole("radio", { name: /Alt Doctor/i })[0]);
    await user.click(screen.getAllByRole("button", { name: "Confirm check-in" })[0]);

    await waitFor(() => {
      expect(mockUpdateStatus).toHaveBeenCalledWith("appt-1", {
        status: "checked_in",
        doctor_id: "doc-alt",
      });
    });
  });

  it("disables confirm in reassign mode when current doctor remains selected", () => {
    renderDialog(
      { ...baseAppointment, status: "checked_in", doctor_id: "doc-booked" },
      "reassign",
    );
    expect(screen.getByRole("button", { name: "Confirm change" })).toBeDisabled();
  });

  it("sends checked_in payload with doctor_id when reassigning", async () => {
    const user = userEvent.setup();
    renderDialog(
      { ...baseAppointment, status: "checked_in", doctor_id: "doc-booked" },
      "reassign",
    );

    await user.click(screen.getAllByRole("radio", { name: /Alt Doctor/i })[0]);
    await user.click(screen.getAllByRole("button", { name: "Confirm change" })[0]);

    await waitFor(() => {
      expect(mockUpdateStatus).toHaveBeenCalledWith("appt-1", {
        status: "checked_in",
        doctor_id: "doc-alt",
      });
    });
  });

  it("shows toast error and keeps dialog open on API failure", async () => {
    mockUpdateStatus.mockRejectedValue(new Error("Network down"));
    const user = userEvent.setup();
    renderDialog(baseAppointment);

    await user.click(screen.getAllByRole("button", { name: "Confirm check-in" })[0]);

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalled();
    });
    expect(screen.getByText("Select doctor for check-in")).toBeInTheDocument();
  });
});
