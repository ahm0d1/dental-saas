import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WaitlistEntryModal } from "./WaitlistEntryModal";
import { WaitlistEntry } from "../types";

const { mutateAsync, updateMutateAsync } = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
}));

// A stable reference, like the memoized schedule the real hook returns.
const schedule = vi.hoisted(() =>
  Object.fromEntries(
    ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"].map((day) => [
      day,
      { is_open: true, open: "09:00", close: "21:00" },
    ])
  )
);

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en" as const,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

vi.mock("@/features/clinic/hours/useClinicHours", () => ({
  useClinicHours: () => ({
    timezone: "Africa/Cairo",
    schedule,
  }),
}));

vi.mock("@/features/appointments/components/PatientSelect", () => ({
  PatientSelect: () => <div data-testid="patient-select" />,
}));

vi.mock("@/features/appointments/components/DoctorSelect", () => ({
  DoctorSelect: () => <div data-testid="doctor-select" />,
}));

vi.mock("@/features/treatments/components/ServiceSelect", () => ({
  ServiceSelect: () => <div data-testid="service-select" />,
}));

vi.mock("../hooks/useWaitlistMutations", () => ({
  useCreateWaitlistEntry: () => ({ mutateAsync, isPending: false }),
  useUpdateWaitlistEntry: () => ({ mutateAsync: updateMutateAsync, isPending: false }),
}));

describe("WaitlistEntryModal", () => {
  afterEach(() => {
    cleanup();
    mutateAsync.mockReset();
    updateMutateAsync.mockReset();
  });

  it("shows an error and does not submit when duration is below 5", async () => {
    const user = userEvent.setup();
    render(<WaitlistEntryModal isOpen onClose={vi.fn()} />);

    const duration = await screen.findByRole("spinbutton", { name: "Duration (minutes)" });
    await user.clear(duration);
    await user.type(duration, "4");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Duration must be between 5 and 120 minutes.")).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("shows time inputs for a custom period and rejects an end before the start", async () => {
    const user = userEvent.setup();
    render(<WaitlistEntryModal isOpen onClose={vi.fn()} />);

    expect(screen.queryByLabelText("From")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Morning/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Evening/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Custom" }));
    // The day has 96 times, so filter before choosing. A click through the
    // full list is slow enough to trip the suite timeout.
    const pickTime = (name: string, label: string) => {
      fireEvent.click(screen.getByRole("combobox", { name }));
      fireEvent.change(screen.getByRole("textbox", { name: "Search" }), { target: { value: label.slice(0, 4) } });
      fireEvent.click(screen.getByRole("option", { name: label }));
    };
    pickTime("From", "12:00 PM");
    pickTime("To", "11:00 AM");
    await user.type(screen.getByRole("spinbutton", { name: "Duration (minutes)" }), "30");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("The end time must be after the start time.")).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("opens an entry on its preset and saves without patient_id or unchanged dates", async () => {
    const user = userEvent.setup();
    updateMutateAsync.mockResolvedValue({});
    const entry: WaitlistEntry = {
      id: "entry-1",
      patient: { id: "patient-1", full_name: "Nada Hassan", phone: null, date_of_birth: null, age: null },
      preferred_doctor: null,
      treatment: null,
      date_from: "2026-11-01",
      date_to: null,
      time_from: "15:00",
      time_to: "21:00",
      duration_minutes: 30,
      status: "waiting",
      is_expired: false,
      appointment_id: null,
      notes: null,
      created_at: "2026-10-31T08:00:00.000Z",
    };
    render(<WaitlistEntryModal isOpen onClose={vi.fn()} entry={entry} />);

    expect(screen.getByRole("button", { name: /Evening/ })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateMutateAsync).toHaveBeenCalledTimes(1);
    const { id, payload } = updateMutateAsync.mock.calls[0][0];
    expect(id).toBe("entry-1");
    expect(payload).not.toHaveProperty("patient_id");
    expect(payload).not.toHaveProperty("date_from");
    expect(payload).toMatchObject({ time_from: "15:00", time_to: "21:00", duration_minutes: 30 });
  });
});
