import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppointmentFormModal } from "./AppointmentFormModal";

vi.mock("@/features/treatments/components/ServiceSelect", () => ({
  ServiceSelect: ({
    onChange,
  }: {
    onChange: (id: string, service: { default_price: number; estimated_duration_minutes: number } | null) => void;
  }) => (
    <button
      type="button"
      data-testid="pick-service"
      onClick={() => onChange("svc-1", { default_price: 200, estimated_duration_minutes: 45 })}
    >
      Pick service
    </button>
  ),
}));

vi.mock("./DoctorSelect", () => ({
  DoctorSelect: ({ onChange }: { onChange: (id: string) => void }) => (
    <select data-testid="doctor" onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      <option value="doc-1">Dr</option>
    </select>
  ),
}));

vi.mock("./PatientSelect", () => ({
  PatientSelect: ({ onChange }: { onChange: (id: string) => void }) => (
    <select data-testid="patient" onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      <option value="pat-1">Pat</option>
    </select>
  ),
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/icons", () => ({
  CalenderIcon: (props: React.SVGProps<SVGSVGElement>) => <svg {...props} />,
}));

vi.mock("../hooks/useDoctorDayAppointments", () => ({
  useDoctorDayAppointments: () => ({
    bookedAppointments: [],
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

function renderModal() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AppointmentFormModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} initialPatientId="pat-1" />
    </QueryClientProvider>
  );
}

describe("AppointmentFormModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("fills duration and fee from service and allows editing", async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByTestId("pick-service"));

    const [duration, fee] = screen.getAllByRole("spinbutton");

    expect(duration).toHaveValue(45);
    expect(fee).toHaveValue(200);

    await user.clear(duration);
    await user.type(duration, "60");
    await user.clear(fee);
    await user.type(fee, "175");

    expect(duration).toHaveValue(60);
    expect(fee).toHaveValue(175);
  });

  it("attaches the date picker calendar to the date input", async () => {
    renderModal();

    const dateInput = await waitFor(() => {
      const el = document.querySelector<HTMLInputElement & { _flatpickr?: unknown }>(
        'input[id^="appt-date-"]'
      );
      expect(el).not.toBeNull();
      return el!;
    });

    expect(dateInput._flatpickr).toBeDefined();
  });
});
