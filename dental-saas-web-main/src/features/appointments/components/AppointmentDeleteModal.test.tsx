import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Appointment } from "@/types";
import { AppointmentDeleteModal } from "./AppointmentDeleteModal";

const { deleteAppointment, showPrompt, showMatches } = vi.hoisted(() => ({
  deleteAppointment: vi.fn(),
  showPrompt: vi.fn(),
  showMatches: vi.fn(),
}));

vi.mock("../api/appointmentsApi", () => ({
  appointmentsApi: { deleteAppointment },
}));

vi.mock("@/features/waitlist/store/requeuePrompt", () => ({
  showWaitlistRequeuePrompt: showPrompt,
}));

vi.mock("@/features/waitlist/store/freedSlotPrompt", () => ({
  showWaitlistMatchesForSlot: showMatches,
}));

vi.mock("@/features/clinic/hours/useClinicHours", () => ({
  useClinicHours: () => ({ timezone: "Africa/Cairo" }),
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
vi.mock("@/icons", () => ({ AlertIcon: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

const appointment = {
  id: "appt-1",
  patient_id: "patient-1",
  doctor_id: "doctor-1",
  scheduled_at: "2099-01-05T08:00:00.000Z",
  duration_minutes: 30,
} as Appointment;

describe("AppointmentDeleteModal", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("passes the requeued waitlist entry to the prompt", async () => {
    const user = userEvent.setup();
    const requeued = { id: "entry-1" };
    deleteAppointment.mockResolvedValue({ requeued_waitlist_entry: requeued });
    const onSuccess = vi.fn();

    render(<AppointmentDeleteModal isOpen onClose={vi.fn()} appointment={appointment} onSuccess={onSuccess} />);
    await user.click(screen.getByRole("button", { name: "Delete Appointment" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(deleteAppointment).toHaveBeenCalledWith("appt-1");
    expect(showPrompt).toHaveBeenCalledWith(requeued);
    expect(showMatches).toHaveBeenCalledWith(
      expect.objectContaining({ doctorId: "doctor-1", date: "2099-01-05", time: "10:00", patientId: "patient-1" })
    );
  });

  it("asks nothing when no entry was requeued", async () => {
    const user = userEvent.setup();
    deleteAppointment.mockResolvedValue({ requeued_waitlist_entry: null });

    render(<AppointmentDeleteModal isOpen onClose={vi.fn()} appointment={appointment} onSuccess={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Delete Appointment" }));

    await waitFor(() => expect(showPrompt).toHaveBeenCalledWith(null));
  });
});
