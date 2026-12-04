import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Patient } from "@/types";
import { PatientSelect } from "./PatientSelect";

const permissions = vi.hoisted(() => ({ create: false }));

const mockGetPatients = vi.fn();
const mockGetPatient = vi.fn();

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
vi.mock("@/icons", () => ({
  CloseLineIcon: () => <span data-testid="clear-icon" />,
  UserIcon: () => <span />,
  PlusIcon: () => <span data-testid="plus-icon" />,
}));
vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
  useCan: (action: string) => action === "patient:create" && permissions.create,
}));
vi.mock("@/features/patients/components/PatientFormModal", () => ({
  PatientFormModal: ({
    isOpen,
    onSuccess,
  }: {
    isOpen: boolean;
    onSuccess: (patient: Patient) => void;
  }) =>
    isOpen ? (
      <button
        type="button"
        onClick={() =>
          onSuccess({
            id: "p-new",
            full_name: "Nada Hassan",
            phone: "01055556666",
            created_at: "2026-11-01T00:00:00Z",
            updated_at: "2026-11-01T00:00:00Z",
          })
        }
      >
        Save new patient
      </button>
    ) : null,
}));
vi.mock("@/features/patients/api/patientsApi", () => ({
  patientsApi: {
    getPatients: (...args: unknown[]) => mockGetPatients(...args),
    getPatient: (...args: unknown[]) => mockGetPatient(...args),
  },
}));

describe("PatientSelect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    permissions.create = false;
    mockGetPatients.mockResolvedValue({
      items: [{ id: "p-1", full_name: "Ali Hassan", phone: "0100" }],
    });
    mockGetPatient.mockResolvedValue({ id: "p-2", full_name: "Sara Nabil", phone: "0200" });
  });

  afterEach(() => cleanup());

  it("loads patients on open and selects one", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PatientSelect value="" onChange={onChange} />);

    const combo = screen.getByRole("combobox", { name: /Patient/i });
    await user.click(combo);

    await waitFor(() => expect(mockGetPatients).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("option", { name: /Ali Hassan/i })).toBeInTheDocument());
    await user.click(screen.getByRole("option", { name: /Ali Hassan/i }));
    expect(onChange).toHaveBeenCalledWith("p-1");
  });

  it("debounces search and queries with search term", async () => {
    const user = userEvent.setup();
    render(<PatientSelect value="" onChange={vi.fn()} />);
    const combo = screen.getByRole("combobox", { name: /Patient/i });
    await user.click(combo);
    await waitFor(() => expect(mockGetPatients).toHaveBeenCalled());

    await user.clear(combo);
    await user.type(combo, "Sara");
    await waitFor(
      () => expect(mockGetPatients).toHaveBeenCalledWith(expect.objectContaining({ search: "Sara" })),
      { timeout: 2000 }
    );
  });

  it("shows preselected patient label and clears selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PatientSelect value="p-2" onChange={onChange} initialPatientName="Sara Nabil" />);

    await waitFor(() => expect(mockGetPatient).toHaveBeenCalledWith("p-2"));
    const combo = screen.getByRole("combobox", { name: /Patient/i });
    await waitFor(() => expect(combo).toHaveValue("Sara Nabil"));

    await user.click(screen.getByTitle(/Clear/i));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("hides add-patient without patient:create and shows it when allowed", () => {
    const { rerender } = render(<PatientSelect allowCreate value="" onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Add new patient" })).not.toBeInTheDocument();

    permissions.create = true;
    rerender(<PatientSelect allowCreate value="" onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Add new patient" })).toBeEnabled();
  });

  it("disables add-patient when the picker is disabled", () => {
    permissions.create = true;
    render(<PatientSelect allowCreate disabled value="" onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Add new patient" })).toBeDisabled();
  });

  it("selects the patient saved from the modal", async () => {
    permissions.create = true;
    const user = userEvent.setup();
    const onChange = vi.fn();

    function Harness() {
      const [id, setId] = useState("");
      return (
        <PatientSelect
          allowCreate
          value={id}
          onChange={(next) => {
            onChange(next);
            setId(next);
          }}
        />
      );
    }

    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Add new patient" }));
    await user.click(screen.getByRole("button", { name: "Save new patient" }));

    expect(onChange).toHaveBeenCalledWith("p-new");
    expect(screen.getByRole("combobox", { name: /Patient/i })).toHaveValue("Nada Hassan");
    expect(mockGetPatient).not.toHaveBeenCalled();
  });
});
