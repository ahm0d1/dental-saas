import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UnresolvedVisitsCard } from "./UnresolvedVisitsCard";

const mockGetUnresolved = vi.fn();
const mockUpdateStatus = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("@/features/appointments/api/appointmentsApi", () => ({
  appointmentsApi: {
    getUnresolvedAppointments: (...args: unknown[]) => mockGetUnresolved(...args),
    updateAppointmentStatus: (...args: unknown[]) => mockUpdateStatus(...args),
  },
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    apiEvents: {
      ...actual.apiEvents,
      triggerAppointmentsRefresh: vi.fn(),
    },
  };
});

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en",
    isRTL: false,
  }),
  useToast: () => ({
    toast: { success: mockToastSuccess, error: vi.fn() },
  }),
  useEnumLabels: () => ({
    getLabel: (_type: string, value: string) => value,
  }),
}));

const mockShowRequeuePrompt = vi.fn();

vi.mock("@/features/waitlist/store/requeuePrompt", () => ({
  showWaitlistRequeuePrompt: (...args: unknown[]) => mockShowRequeuePrompt(...args),
}));

vi.mock("@/components/common/ToothSpinner", () => ({
  default: () => null,
}));

vi.mock("@/icons", () => ({
  AlertIcon: () => null,
}));

function renderCard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <UnresolvedVisitsCard />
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

describe("UnresolvedVisitsCard", () => {
  it("renders nothing when there are no unresolved visits", async () => {
    mockGetUnresolved.mockResolvedValue({ items: [], meta: { total: 0 } });

    const { container } = renderCard();

    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });

  it("resolves a stale visit via status update and invalidates related data", async () => {
    mockGetUnresolved.mockResolvedValue({
      items: [
        {
          id: "appt-stale",
          patient_name: "Jane Doe",
          doctor_name: "Dr. Smith",
          scheduled_at: "2026-10-06T10:00:00.000Z",
          status: "checked_in",
        },
      ],
      meta: { total: 1 },
    });

    renderCard();

    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Completed" }));

    await waitFor(() => {
      expect(mockUpdateStatus).toHaveBeenCalledWith("appt-stale", { status: "completed" });
    });
    expect(mockToastSuccess).toHaveBeenCalled();
  });

  it("passes a waitlist entry put back by a cancellation to the prompt", async () => {
    const requeued = { id: "entry-1" };
    mockUpdateStatus.mockResolvedValue({ id: "appt-stale", requeued_waitlist_entry: requeued });
    mockGetUnresolved.mockResolvedValue({
      items: [
        {
          id: "appt-stale",
          patient_name: "Jane Doe",
          doctor_name: "Dr. Smith",
          scheduled_at: "2026-10-06T10:00:00.000Z",
          status: "checked_in",
        },
      ],
      meta: { total: 1 },
    });

    renderCard();
    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Cancelled" }));

    await waitFor(() => {
      expect(mockShowRequeuePrompt).toHaveBeenCalledWith(requeued);
    });
  });
});
