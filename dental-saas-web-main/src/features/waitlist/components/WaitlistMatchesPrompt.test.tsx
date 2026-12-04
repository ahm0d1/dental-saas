import React from "react";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WaitlistMatchesPrompt } from "./WaitlistMatchesPrompt";
import { closeWaitlistMatches, showWaitlistMatchesForSlot, useFreedWaitlistSlot } from "../store/freedSlotPrompt";
import { closeWaitlistRequeuePrompt, showWaitlistRequeuePrompt } from "../store/requeuePrompt";
import { WaitlistEntry } from "../types";

const { matches, book, triggerRefresh } = vi.hoisted(() => ({
  matches: vi.fn(),
  book: vi.fn(),
  triggerRefresh: vi.fn(),
}));

vi.mock("../api/waitlistApi", () => ({ waitlistApi: { matches, book } }));
vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
vi.mock("@/features/clinic/hours/useClinicHours", () => ({
  useClinicHours: () => ({ timezone: "Africa/Cairo" }),
}));
vi.mock("@/features/treatments/api/treatmentsApi", () => ({
  treatmentTemplatesApi: { getTemplate: vi.fn() },
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiEvents: { triggerAppointmentsRefresh: triggerRefresh },
}));
vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en" as const,
    formatDateTime: (value: string) => value,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useCan: () => true,
}));

const entry: WaitlistEntry = {
  id: "entry-1",
  patient: { id: "patient-2", full_name: "Nada Hassan", phone: "01012345678", date_of_birth: null, age: null },
  preferred_doctor: null,
  treatment: null,
  date_from: "2026-11-20",
  date_to: null,
  time_from: "10:30",
  time_to: "15:00",
  duration_minutes: 30,
  status: "waiting",
  is_expired: false,
  appointment_id: null,
  notes: null,
  created_at: "2026-11-10T08:00:00.000Z",
};

const slot = {
  doctorId: "doctor-1",
  doctorName: "Dr. Mona",
  date: "2026-11-20",
  time: "10:00",
  durationMinutes: 60,
  patientId: "patient-1",
};

function SlotProbe() {
  const current = useFreedWaitlistSlot();
  return <span data-testid="slot">{current ? "open" : "none"}</span>;
}

function renderPrompt() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WaitlistMatchesPrompt />
      <SlotProbe />
    </QueryClientProvider>
  );
}

describe("WaitlistMatchesPrompt", () => {
  afterEach(() => {
    act(() => {
      closeWaitlistMatches();
      closeWaitlistRequeuePrompt();
    });
    cleanup();
    vi.clearAllMocks();
  });

  it("pops up with the waiting patients, leaving out the patient who gave up the slot", async () => {
    matches.mockResolvedValue([entry]);
    renderPrompt();

    act(() => showWaitlistMatchesForSlot(slot));

    expect(await screen.findByText("A slot just opened")).toBeInTheDocument();
    expect(screen.getByText("Nada Hassan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "01012345678" })).toHaveAttribute("href", "tel:01012345678");
    expect(matches).toHaveBeenCalledWith({
      doctor_id: "doctor-1",
      date: "2026-11-20",
      time: "10:00",
      duration_minutes: 60,
      exclude_patient_id: "patient-1",
    });
  });

  it("books after a confirm, at the later of the slot and the window start, then closes", async () => {
    const user = userEvent.setup();
    matches.mockResolvedValue([entry]);
    book.mockResolvedValue({});
    renderPrompt();
    act(() => showWaitlistMatchesForSlot(slot));

    await user.click(await screen.findByRole("button", { name: "Book at 10:30 AM" }));
    expect(book).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    await waitFor(() => expect(book).toHaveBeenCalledTimes(1));
    expect(book).toHaveBeenCalledWith("entry-1", {
      doctor_id: "doctor-1",
      scheduled_at: "2026-11-20T08:30:00.000Z",
      duration_minutes: 30,
    });
    await waitFor(() => expect(screen.getByTestId("slot")).toHaveTextContent("none"));
    expect(triggerRefresh).toHaveBeenCalled();
  });

  it("forgets the slot quietly when nobody fits", async () => {
    matches.mockResolvedValue([]);
    renderPrompt();

    act(() => showWaitlistMatchesForSlot(slot));

    await waitFor(() => expect(screen.getByTestId("slot")).toHaveTextContent("none"));
    expect(screen.queryByText("A slot just opened")).not.toBeInTheDocument();
  });

  it("waits while the still-needs-appointment prompt is open", async () => {
    matches.mockResolvedValue([entry]);
    renderPrompt();

    act(() => {
      showWaitlistRequeuePrompt({ ...entry, id: "entry-9" });
      showWaitlistMatchesForSlot(slot);
    });
    await waitFor(() => expect(matches).toHaveBeenCalled());
    expect(screen.queryByText("A slot just opened")).not.toBeInTheDocument();

    act(() => closeWaitlistRequeuePrompt());
    expect(await screen.findByText("A slot just opened")).toBeInTheDocument();
  });
});
