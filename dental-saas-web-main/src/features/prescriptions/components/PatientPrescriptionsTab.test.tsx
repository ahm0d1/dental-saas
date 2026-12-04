import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { Column } from "@/components/common/DataTable";
import { Prescription } from "@/types";
import { PatientPrescriptionsTab } from "./PatientPrescriptionsTab";

const { authState, toastError, getPatientPrescriptions, deletePrescription } = vi.hoisted(() => ({
  authState: {
    canWrite: true,
    user: { id: "doc-1", role: "doctor" },
  },
  toastError: vi.fn(),
  getPatientPrescriptions: vi.fn(),
  deletePrescription: vi.fn(),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    formatDate: (value: string) => value,
    formatNumber: (value: number) => String(value),
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: toastError, info: vi.fn() } }),
  useCan: (action?: string) => (action === "prescription:write" ? authState.canWrite : false),
  useAuth: () => ({ user: authState.user }),
}));

vi.mock("@/icons", () => ({
  PlusIcon: () => null,
  CloseLineIcon: () => null,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/components/common/DataTable", () => ({
  DataTable: ({
    columns,
    data,
  }: {
    columns: Column<Prescription>[];
    data: Prescription[];
  }) => (
    <div>
      {data.map((row) => (
        <div key={row.id}>
          {columns.map((column) => (
            <div key={column.header}>{column.cell ? column.cell(row) : null}</div>
          ))}
        </div>
      ))}
    </div>
  ),
}));

vi.mock("../api/prescriptionsApi", () => ({
  prescriptionsApi: {
    getPatientPrescriptions: (...args: unknown[]) => getPatientPrescriptions(...args),
    deletePrescription: (...args: unknown[]) => deletePrescription(...args),
  },
}));

vi.mock("../hooks/usePrescriptionTemplate", () => ({
  usePrescriptionTemplate: () => ({
    data: { temporary_url: null, layout: null },
    isError: false,
    isPending: false,
    isSuccess: true,
    refetch: vi.fn(),
  }),
}));

vi.mock("html-to-image", () => ({
  toPng: vi.fn(),
}));

const prescription: Prescription = {
  id: "rx-1",
  patient_id: "p-1",
  doctor_id: "doc-1",
  doctor_name: "Dr Ada",
  appointment_id: null,
  notes: "After food",
  items: [
    {
      id: "item-1",
      medicine_id: "med-1",
      name: "Amoxicillin",
      dose: "500 mg",
      frequency: "3 times a day",
      duration: "5 days",
      instructions: "After food",
      sort_order: 0,
    },
  ],
  created_at: "2026-10-27T10:00:00.000Z",
};

function renderTab() {
  return render(<PatientPrescriptionsTab patientId="p-1" />);
}

describe("PatientPrescriptionsTab actions", () => {
  beforeEach(() => {
    authState.canWrite = true;
    authState.user = { id: "doc-1", role: "doctor" };
    toastError.mockReset();
    getPatientPrescriptions.mockResolvedValue({
      items: [prescription],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 1 },
    });
    deletePrescription.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows edit and delete for the prescribing doctor", async () => {
    renderTab();
    expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New prescription" })).toBeInTheDocument();
  });

  it("hides edit and delete for a doctor who did not write it", async () => {
    authState.user = { id: "doc-2", role: "doctor" };
    renderTab();
    expect(await screen.findByRole("button", { name: "View" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("shows edit and delete for the clinic owner", async () => {
    authState.user = { id: "owner-1", role: "owner" };
    renderTab();
    expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("hides new, edit, and delete without prescription:write", async () => {
    authState.canWrite = false;
    renderTab();
    expect(await screen.findByRole("button", { name: "View" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New prescription" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("shows a clear message when delete is forbidden", async () => {
    deletePrescription.mockRejectedValue(new ApiError("Forbidden", 403));
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Delete this prescription?")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(toastError).toHaveBeenCalledWith("You can only change prescriptions you wrote.");
    });
  });
});
