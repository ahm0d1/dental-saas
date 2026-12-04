import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TodayAppointmentsCard } from "./TodayAppointmentsCard";
import { Appointment } from "@/types";

vi.mock("@/hooks", () => ({
  useAuth: () => ({
    user: { id: "rec-1", role: "receptionist" as const, name: "Reception" },
  }),
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en" as const,
    formatTime: () => "10:00 AM",
  }),
  useEnumLabels: () => ({
    getLabel: (_type: string, value: string) => value,
  }),
}));

vi.mock("@/icons", () => ({
  CalenderIcon: () => <span />,
  MoreDotIcon: () => <span />,
  PlusIcon: () => <span />,
}));

vi.mock("@/features/clinic/hours/useClinicHours", () => ({
  useClinicHours: () => ({
    computeVisibleHourRange: () => ({ startHour: 9, endHour: 17 }),
    isClosedDay: () => false,
  }),
}));

vi.mock("@/features/doctors/api/doctorsApi", () => ({
  doctorsApi: {
    getDoctors: () => Promise.resolve([{ id: "doc-1", name: "Ada" }]),
  },
}));

vi.mock("@/features/appointments/components/PatientArrivedButton", () => ({
  PatientArrivedButton: () => null,
}));

vi.mock("@/features/appointments/components/CheckInDoctorPicker", () => ({
  CheckInDoctorPicker: ({
    isOpen,
    mode,
  }: {
    isOpen: boolean;
    mode?: string;
  }) => (isOpen ? <div role="dialog" data-mode={mode} /> : null),
}));

function checkedInToday(): Appointment {
  const scheduled = new Date();
  scheduled.setHours(10, 0, 0, 0);
  return {
    id: "appt-1",
    patient_id: "patient-1",
    doctor_id: "doc-1",
    doctor: { id: "doc-1", name: "Ada" },
    patient: { id: "patient-1", name: "Patient 1" },
    scheduled_at: scheduled.toISOString(),
    duration_minutes: 30,
    status: "checked_in",
    created_by: "user-1",
    created_at: scheduled.toISOString(),
  };
}

function renderCard(onSelectAppointment?: (appt: Appointment) => void) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <TodayAppointmentsCard
        appointments={[checkedInToday()]}
        isLoading={false}
        onSelectAppointment={onSelectAppointment}
      />
    </QueryClientProvider>,
  );
}

describe("TodayAppointmentsCard change doctor", () => {
  afterEach(() => cleanup());

  it("opens the reassign picker after the card menu closes", async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(screen.getByRole("button", { name: "Appointment actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Change doctor" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    const picker = screen.getByRole("dialog");
    expect(picker).toHaveAttribute("data-mode", "reassign");
  });

  it("closes the card menu on an outside click without opening the card", async () => {
    const user = userEvent.setup();
    const onSelectAppointment = vi.fn();
    renderCard(onSelectAppointment);

    await user.click(screen.getByRole("button", { name: "Appointment actions" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    await user.click(screen.getByText("Patient 1"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onSelectAppointment).not.toHaveBeenCalled();

    await user.click(screen.getByText("Patient 1"));
    expect(onSelectAppointment).toHaveBeenCalledTimes(1);
  });
});
