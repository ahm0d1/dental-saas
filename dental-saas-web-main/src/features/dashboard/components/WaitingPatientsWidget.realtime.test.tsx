import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WaitingPatientsWidget } from "./WaitingPatientsWidget";
import {
  PatientCheckedInEvent,
  PatientReassignedEvent,
} from "@/hooks/useDoctorQueueRealtime";
import { waitingPatientsQueryKeysForDoctor } from "@/features/dashboard/utils/waitingPatientsQuery";

const mockGetAppointments = vi.fn();
let mockDoctorId = "doc-old";
let onCheckedIn: ((event: PatientCheckedInEvent) => void) | undefined;
let onReassigned: ((event: PatientReassignedEvent) => void) | undefined;

vi.mock("@/features/appointments/api/appointmentsApi", () => ({
  appointmentsApi: {
    getAppointments: (...args: unknown[]) => mockGetAppointments(...args),
    updateAppointmentStatus: vi.fn(),
  },
}));

vi.mock("@/hooks/useDoctorQueueRealtime", () => ({
  useDoctorQueueRealtime: (
    _token: unknown,
    _tenantId: unknown,
    _doctorId: unknown,
    checkedIn: (event: PatientCheckedInEvent) => void,
    reassigned?: (event: PatientReassignedEvent) => void,
  ) => {
    onCheckedIn = checkedIn;
    onReassigned = reassigned;
    return {
      connectionState: "connected" as const,
      subscriptionState: "subscribed" as const,
    };
  },
}));

vi.mock("@/hooks", () => ({
  useAuth: () => ({
    user: { id: mockDoctorId, role: "doctor" as const, tenant: { id: "tenant-1" } },
    token: "token",
  }),
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
  useToast: () => ({
    toast: { success: vi.fn(), error: vi.fn() },
  }),
}));

vi.mock("@/components/common/ToothSpinner", () => ({
  default: () => null,
}));

vi.mock("@/icons", () => ({
  GroupIcon: () => null,
  TimeIcon: () => null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

function renderWidget(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <WaitingPatientsWidget />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  onCheckedIn = undefined;
  onReassigned = undefined;
});

beforeEach(() => {
  vi.clearAllMocks();
  mockDoctorId = "doc-old";
});

describe("WaitingPatientsWidget realtime queue sync", () => {
  it("removes a patient for the old doctor after patient.reassigned without manual refresh", async () => {
    mockGetAppointments.mockImplementation((params: { status?: string }) => {
      if (params.status === "checked_in") {
        return Promise.resolve({
          items: [
            {
              id: "appt-1",
              patient_id: "patient-1",
              doctor_id: "doc-old",
              scheduled_at: "2026-10-08T10:00:00.000Z",
              duration_minutes: 30,
              status: "checked_in",
              checked_in_at: "2026-10-08T09:00:00.000Z",
              patient: { id: "patient-1", name: "Jane Doe" },
            },
          ],
          meta: { total: 1 },
        });
      }
      return Promise.resolve({ items: [], meta: { total: 0 } });
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    renderWidget(queryClient);

    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();

    mockGetAppointments.mockImplementation((params: { status?: string }) => {
      if (params.status === "checked_in") {
        return Promise.resolve({ items: [], meta: { total: 0 } });
      }
      return Promise.resolve({ items: [], meta: { total: 0 } });
    });

    onReassigned?.({
      appointment_id: "appt-1",
      patient_id: "patient-1",
      old_doctor_id: "doc-old",
      new_doctor_id: "doc-new",
    });

    const keys = waitingPatientsQueryKeysForDoctor("doc-old");
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: keys.checkedIn });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: keys.inVisit });
    });

    await waitFor(() => {
      expect(screen.queryByText("Jane Doe")).not.toBeInTheDocument();
    });
  });

  it("adds a patient for the new doctor after patient.checked-in without manual refresh", async () => {
    mockDoctorId = "doc-new";

    mockGetAppointments.mockImplementation((params: { status?: string }) => {
      if (params.status === "checked_in") {
        return Promise.resolve({ items: [], meta: { total: 0 } });
      }
      return Promise.resolve({ items: [], meta: { total: 0 } });
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    renderWidget(queryClient);

    await waitFor(() => {
      expect(mockGetAppointments).toHaveBeenCalled();
    });

    mockGetAppointments.mockImplementation((params: { status?: string }) => {
      if (params.status === "checked_in") {
        return Promise.resolve({
          items: [
            {
              id: "appt-1",
              patient_id: "patient-1",
              doctor_id: "doc-new",
              scheduled_at: "2026-10-08T10:00:00.000Z",
              duration_minutes: 30,
              status: "checked_in",
              checked_in_at: "2026-10-08T09:00:00.000Z",
              patient: { id: "patient-1", name: "Jane Doe" },
            },
          ],
          meta: { total: 1 },
        });
      }
      return Promise.resolve({ items: [], meta: { total: 0 } });
    });

    onCheckedIn?.({
      appointment_id: "appt-1",
      patient_id: "patient-1",
      patient_name: "Jane Doe",
      checked_in_at: "2026-10-08T09:00:00.000Z",
    });

    const keys = waitingPatientsQueryKeysForDoctor("doc-new");
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: keys.checkedIn });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: keys.inVisit });
    });

    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
  });
});
