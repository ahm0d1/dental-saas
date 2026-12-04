import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WaitingPatientsWidget } from "./WaitingPatientsWidget";

const mockGetAppointments = vi.fn();

vi.mock("@/features/appointments/api/appointmentsApi", () => ({
  appointmentsApi: {
    getAppointments: (...args: unknown[]) => mockGetAppointments(...args),
    updateAppointmentStatus: vi.fn(),
  },
}));

vi.mock("@/hooks/useDoctorQueueRealtime", () => ({
  useDoctorQueueRealtime: () => ({
    connectionState: "connected",
    subscriptionState: "subscribed",
  }),
}));

vi.mock("@/hooks", () => ({
  useAuth: () => ({
    user: { id: "doc-1", role: "doctor" as const, tenant: { id: "tenant-1" } },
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

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAppointments.mockResolvedValue({ items: [], meta: { total: 0 } });
});

describe("WaitingPatientsWidget", () => {
  it("loads checked_in and in_progress using today's lifecycle timestamps", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <WaitingPatientsWidget />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(mockGetAppointments).toHaveBeenCalled();
    });

    const calls = mockGetAppointments.mock.calls.map((call) => call[0] as Record<string, string>);
    const checkedInCall = calls.find((params) => params.status === "checked_in");
    const inProgressCall = calls.find((params) => params.status === "in_progress");

    expect(checkedInCall).toBeDefined();
    expect(checkedInCall?.checked_in_from).toBeDefined();
    expect(checkedInCall?.checked_in_to).toBeDefined();
    expect(checkedInCall?.date_from).toBeUndefined();
    expect(checkedInCall?.date_to).toBeUndefined();

    expect(inProgressCall).toBeDefined();
    expect(inProgressCall?.started_from).toBeDefined();
    expect(inProgressCall?.started_to).toBeDefined();
    expect(inProgressCall?.date_from).toBeUndefined();
  });
});
