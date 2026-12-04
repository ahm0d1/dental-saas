import React from "react";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WaitlistRequeuePrompt } from "./WaitlistRequeuePrompt";
import { closeWaitlistRequeuePrompt, showWaitlistRequeuePrompt } from "../store/requeuePrompt";
import { WaitlistEntry } from "../types";

const { removeMutateAsync, permissions } = vi.hoisted(() => ({
  removeMutateAsync: vi.fn(),
  permissions: { manage: true },
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en" as const,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useCan: () => permissions.manage,
}));

vi.mock("../hooks/useWaitlistMutations", () => ({
  useRemoveWaitlistEntry: () => ({ mutateAsync: removeMutateAsync, isPending: false }),
}));

vi.mock("./WaitlistEntryModal", () => ({
  WaitlistEntryModal: ({ entry }: { entry: WaitlistEntry }) => (
    <div data-testid="edit-modal">{entry.id}</div>
  ),
}));

const entry: WaitlistEntry = {
  id: "entry-1",
  patient: { id: "patient-1", full_name: "Nada Hassan", phone: null, date_of_birth: null, age: null },
  preferred_doctor: null,
  treatment: null,
  date_from: "2026-11-01",
  date_to: "2026-11-05",
  time_from: null,
  time_to: null,
  duration_minutes: 30,
  status: "waiting",
  is_expired: false,
  appointment_id: null,
  notes: null,
  created_at: "2026-10-31T08:00:00.000Z",
};

function renderPrompt() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <WaitlistRequeuePrompt />
    </QueryClientProvider>
  );
}

describe("WaitlistRequeuePrompt", () => {
  afterEach(() => {
    act(() => closeWaitlistRequeuePrompt());
    cleanup();
    removeMutateAsync.mockReset();
    permissions.manage = true;
  });

  it("stays hidden until an entry is put back on the waitlist", () => {
    renderPrompt();
    expect(screen.queryByText(/still need an appointment/)).not.toBeInTheDocument();

    act(() => showWaitlistRequeuePrompt(null));
    expect(screen.queryByText(/still need an appointment/)).not.toBeInTheDocument();

    act(() => showWaitlistRequeuePrompt(entry));
    expect(screen.getByText(/for Nada Hassan\. Does the patient still need an appointment\?/)).toBeInTheDocument();
  });

  it("removes the entry when the patient no longer needs an appointment", async () => {
    const user = userEvent.setup();
    removeMutateAsync.mockResolvedValue({});
    renderPrompt();
    act(() => showWaitlistRequeuePrompt(entry));

    await user.click(screen.getByRole("button", { name: "No, remove from waitlist" }));

    expect(removeMutateAsync).toHaveBeenCalledWith("entry-1");
    await waitFor(() => {
      expect(screen.queryByText(/still need an appointment/)).not.toBeInTheDocument();
    });
  });

  it("opens the edit form to update the dates", async () => {
    const user = userEvent.setup();
    renderPrompt();
    act(() => showWaitlistRequeuePrompt(entry));

    await user.click(screen.getByRole("button", { name: "Yes, update dates" }));

    expect(screen.getByTestId("edit-modal")).toHaveTextContent("entry-1");
    expect(screen.queryByText(/still need an appointment/)).not.toBeInTheDocument();
    expect(removeMutateAsync).not.toHaveBeenCalled();
  });

  it("is not shown without waitlist manage", () => {
    permissions.manage = false;
    renderPrompt();
    act(() => showWaitlistRequeuePrompt(entry));

    expect(screen.queryByText(/still need an appointment/)).not.toBeInTheDocument();
  });
});
