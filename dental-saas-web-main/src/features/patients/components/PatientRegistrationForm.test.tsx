import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { PatientRegistrationForm } from "./PatientRegistrationForm";
import { Patient } from "@/types";

const mockCreate = vi.fn();
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("../api/patientsApi", () => ({
  patientsApi: {
    createPatient: (...args: unknown[]) => mockCreate(...args),
    updatePatient: vi.fn(),
    getPatients: vi.fn().mockResolvedValue({ items: [] }),
    getAddressSuggestions: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({ t: (_k: string, fb: string) => fb }),
  useToast: () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }),
  useEnumLabels: () => ({
    getOptions: () => [
      { value: "male", label: "Male" },
      { value: "female", label: "Female" },
    ],
  }),
  usePermissions: () => ({ canCreateToothRecord: false }),
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

const editPatient: Patient = {
  id: "p-edit",
  full_name: "Existing",
  phone: "01011112222",
  address: "Saved address",
  notes: "Saved notes",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mockCreate.mockResolvedValue({ id: "new-patient-1", full_name: "Test" });
});

describe("PatientRegistrationForm", () => {
  it("renders medical history collapsible with empty summary but notes always visible", () => {
    render(<PatientRegistrationForm variant="page" onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Medical history/i })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.getByText("No allergies or conditions recorded")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Notes$/i })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Clinical or administrative notes...")).toBeVisible();
  });

  it("requires age and address before creating a patient, with gender defaulting to male", async () => {
    const user = userEvent.setup();
    render(<PatientRegistrationForm variant="page" onCancel={vi.fn()} />);
    const addressInput = screen.getByPlaceholderText("Street, building, city...");
    expect(addressInput).toHaveAttribute("maxLength", "255");
    expect(addressInput).toBeRequired();
    expect(screen.getByRole("radio", { name: "Male" })).toHaveAttribute("aria-checked", "true");
    await user.type(screen.getByPlaceholderText("e.g. John Doe"), "Jane");
    await user.type(screen.getByPlaceholderText("e.g. 01001234567"), "01012345678");
    await user.click(screen.getByRole("button", { name: "Register Patient" }));
    expect(mockCreate).not.toHaveBeenCalled();
    expect(screen.getByText("Age is required")).toBeInTheDocument();
    expect(screen.getByText("Address is required")).toBeInTheDocument();
  });

  it("trims address in payload", async () => {
    const user = userEvent.setup();
    render(<PatientRegistrationForm variant="page" onCancel={vi.fn()} />);
    await user.type(screen.getByPlaceholderText("e.g. John Doe"), "Jane");
    await user.type(screen.getByPlaceholderText("e.g. 01001234567"), "01012345678");
    await user.type(screen.getByPlaceholderText("Years"), "30");
    await user.click(screen.getByRole("radio", { name: "Male" }));
    await user.type(screen.getByPlaceholderText("Street, building, city..."), "  123 Road  ");
    await user.click(screen.getByRole("button", { name: "Register Patient" }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate.mock.calls[0][0].address).toBe("123 Road");
    expect(mockCreate.mock.calls[0][0].gender).toBe("male");
    expect(mockCreate.mock.calls[0][0].date_of_birth).toBeTruthy();
  });

  it("loads address in edit mode", () => {
    render(<PatientRegistrationForm variant="page" patient={editPatient} onCancel={vi.fn()} />);
    expect(screen.getByDisplayValue("Saved address")).toBeInTheDocument();
  });

  it("prevents double submit while saving", async () => {
    let resolveCreate: (v: unknown) => void;
    mockCreate.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );
    const user = userEvent.setup();
    render(<PatientRegistrationForm variant="page" onCancel={vi.fn()} />);
    await user.type(screen.getByPlaceholderText("e.g. John Doe"), "Jane");
    await user.type(screen.getByPlaceholderText("e.g. 01001234567"), "01012345678");
    await user.type(screen.getByPlaceholderText("Years"), "30");
    await user.click(screen.getByRole("radio", { name: "Male" }));
    await user.type(screen.getByPlaceholderText("Street, building, city..."), "123 Road");
    const submit = screen.getByRole("button", { name: "Register Patient" });
    await user.click(submit);
    await user.click(submit);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    resolveCreate!({ id: "p1" });
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
  });

  it("shows register and book button on create page", () => {
    render(<PatientRegistrationForm variant="page" onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Register and book appointment" })).toBeInTheDocument();
  });

  it("returns the created patient from the modal and does not navigate", async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    render(<PatientRegistrationForm variant="modal" onCancel={vi.fn()} onSuccess={onSuccess} />);

    expect(screen.queryByRole("button", { name: "Register and book appointment" })).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("e.g. John Doe"), "Jane");
    await user.type(screen.getByPlaceholderText("e.g. 01001234567"), "01012345678");
    await user.type(screen.getByPlaceholderText("Years"), "30");
    await user.click(screen.getByRole("radio", { name: "Male" }));
    await user.type(screen.getByPlaceholderText("Street, building, city..."), "123 Road");
    await user.click(screen.getByRole("button", { name: "Register Patient" }));

    await waitFor(() =>
      expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({ id: "new-patient-1" }))
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("shows a duplicate phone error on the phone field in the modal", async () => {
    mockCreate.mockRejectedValue(
      new ApiError("The phone has already been taken.", 422, {
        phone: ["The phone has already been taken."],
      })
    );
    const user = userEvent.setup();
    render(<PatientRegistrationForm variant="modal" onCancel={vi.fn()} onSuccess={vi.fn()} />);

    await user.type(screen.getByPlaceholderText("e.g. John Doe"), "Jane");
    await user.type(screen.getByPlaceholderText("e.g. 01001234567"), "01012345678");
    await user.type(screen.getByPlaceholderText("Years"), "30");
    await user.click(screen.getByRole("radio", { name: "Male" }));
    await user.type(screen.getByPlaceholderText("Street, building, city..."), "123 Road");
    await user.click(screen.getByRole("button", { name: "Register Patient" }));

    expect(await screen.findAllByText("The phone has already been taken.")).not.toHaveLength(0);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
