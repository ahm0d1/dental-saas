import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChangeDoctorButton } from "./ChangeDoctorButton";
import { Appointment } from "@/types";

const mockOpenModal = vi.fn();

vi.mock("./CheckInDoctorPicker", () => ({
  CheckInDoctorPicker: ({
    isOpen,
    mode,
  }: {
    isOpen: boolean;
    mode?: string;
  }) => (isOpen ? <div data-testid="check-in-picker" data-mode={mode} /> : null),
}));

vi.mock("@/hooks", () => ({
  useAuth: () => ({
    user: { id: "rec-1", role: "receptionist" as const },
  }),
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
  useModal: () => ({
    isOpen: false,
    openModal: mockOpenModal,
    closeModal: vi.fn(),
  }),
}));

const baseAppointment: Appointment = {
  id: "appt-1",
  patient_id: "patient-1",
  doctor_id: "doc-1",
  scheduled_at: "2026-10-07T10:00:00.000Z",
  duration_minutes: 30,
  status: "checked_in",
  created_by: "user-1",
  created_at: "2026-10-07T08:00:00.000Z",
};

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ChangeDoctorButton", () => {
  it("is visible only when appointment is checked_in", () => {
    const { rerender } = render(<ChangeDoctorButton appointment={baseAppointment} />);
    expect(screen.getByRole("button", { name: "Change doctor" })).toBeInTheDocument();

    rerender(
      <ChangeDoctorButton appointment={{ ...baseAppointment, status: "in_progress" }} />,
    );
    expect(screen.queryByRole("button", { name: "Change doctor" })).not.toBeInTheDocument();

    rerender(
      <ChangeDoctorButton appointment={{ ...baseAppointment, status: "scheduled" }} />,
    );
    expect(screen.queryByRole("button", { name: "Change doctor" })).not.toBeInTheDocument();
  });

  it("opens reassign dialog when clicked", async () => {
    const user = userEvent.setup();
    render(<ChangeDoctorButton appointment={baseAppointment} />);
    await user.click(screen.getByRole("button", { name: "Change doctor" }));
    expect(mockOpenModal).toHaveBeenCalled();
  });
});
