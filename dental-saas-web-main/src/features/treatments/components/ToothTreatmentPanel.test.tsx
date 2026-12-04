import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToothDetailTimeline } from "@/features/odontogram/components/ToothDetailTimeline";
import { MedicalRecordPanel } from "@/features/odontogram/components/MedicalRecordPanel";
import { ClinicalServiceQuickPick } from "@/features/treatments/components/ClinicalServiceQuickPick";
import { TreatmentToothInlineRow } from "@/features/treatments/components/TreatmentToothInlineRow";
import { pickComboboxOption } from "@/test/pickComboboxOption";
import { queryKeys } from "@/lib/query/queryKeys";

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
vi.mock("@/features/odontogram/components/TreatmentHistoryTable", () => ({
  TreatmentHistoryTable: () => null,
}));
vi.mock("@/features/invoices/components/InvoiceDetailModal", () => ({
  InvoiceDetailModal: () => null,
}));
vi.mock("@/icons", () => ({ CloseLineIcon: () => <span data-testid="clear-icon" /> }));

const { mockCreatePatientTreatment, mockListActive, mockUpdateTeeth, mockCreateToothNote } = vi.hoisted(() => ({
  mockCreatePatientTreatment: vi.fn(),
  mockListActive: vi.fn(),
  mockUpdateTeeth: vi.fn(),
  mockCreateToothNote: vi.fn(),
}));

const notePerms = vi.hoisted(() => ({ view: false, create: false }));

vi.mock("@/features/odontogram/api/toothNotesApi", () => ({
  toothNotesApi: {
    list: vi.fn(),
    create: (...args: unknown[]) => mockCreateToothNote(...args),
    delete: vi.fn(),
  },
}));

vi.mock("@/features/treatments/utils/invalidateAfterTreatmentChange", () => ({
  invalidateAfterTreatmentChange: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/treatments/api/treatmentsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/treatments/api/treatmentsApi")>();
  return {
    ...actual,
    patientTreatmentsApi: {
      ...actual.patientTreatmentsApi,
      createPatientTreatment: (...args: unknown[]) => mockCreatePatientTreatment(...args),
      updateTeeth: (...args: unknown[]) => mockUpdateTeeth(...args),
    },
    treatmentTemplatesApi: {
      ...actual.treatmentTemplatesApi,
      listActive: (...args: unknown[]) => mockListActive(...args),
    },
  };
});

const roleState: { role: "doctor" | "receptionist" | "owner" | null } = { role: "doctor" };

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en",
    formatCurrency: (n: number) => `$${n}`,
    formatDate: (value: string) => value,
    formatDateTime: (value: string) => value,
  }),
  useRole: () => roleState,
  usePermissions: () => ({
    canChangePrice: roleState.role === "owner" || roleState.role === "doctor",
  }),
  useCan: (action: string) => {
    if (action === "toothRecord:view") return notePerms.view;
    if (action === "toothRecord:create") return notePerms.create;
    return false;
  },
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("Tooth treatment panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    roleState.role = "doctor";
    notePerms.view = false;
    notePerms.create = false;
    mockCreateToothNote.mockResolvedValue({ id: "note-1" });
    mockListActive.mockResolvedValue([
      {
        id: "svc-clinical",
        name_en: "Filling",
        name_ar: "حشو",
        category: "medical",
        scope: "tooth",
        default_price: 120,
        estimated_duration_minutes: 30,
        is_active: true,
      },
      {
        id: "svc-crown",
        name_en: "Crown",
        name_ar: "تاج",
        category: "medical",
        scope: "tooth",
        default_price: 400,
        estimated_duration_minutes: 60,
        is_active: true,
      },
      {
        id: "svc-scaling",
        name_en: "Full mouth scaling",
        name_ar: "ت Scaling",
        category: "preventive",
        scope: "full_mouth",
        default_price: 300,
        estimated_duration_minutes: 60,
        is_active: true,
      },
      {
        id: "svc-visit",
        name_en: "Exam",
        name_ar: "فحص",
        category: "visit",
        scope: "full_mouth",
        default_price: 50,
        estimated_duration_minutes: 20,
        is_active: true,
      },
    ]);
    mockCreatePatientTreatment.mockResolvedValue({ id: "treatment-1" });
  });

  afterEach(() => {
    cleanup();
  });

  it("preselects the chart tooth and does not show a tooth picker on the panel", () => {
    wrap(
      <ToothDetailTimeline
        patientId="patient-1"
        toothNumber="16"
        toothData={{ state: "none", treatments: [] }}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.queryByText(/Add a tooth/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId("clinical-service-quick-pick")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Selected Tooth/i })).toHaveTextContent("6");
  });

  it("creates a treatment in one API call without dentist fields", async () => {
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);

    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1));
    expect(mockCreatePatientTreatment).toHaveBeenCalledWith("patient-1", {
      service_id: "svc-clinical",
      tooth_numbers: ["16"],
      appointment_id: "appt-1",
    });
    const payload = mockCreatePatientTreatment.mock.calls[0][1];
    expect(payload).not.toHaveProperty("dentist_id");
    expect(payload).not.toHaveProperty("doctor_id");
  });

  it("disables quick add for receptionist without appointment", async () => {
    roleState.role = "receptionist";
    wrap(<ClinicalServiceQuickPick patientId="patient-1" toothNumbers={["16"]} onCreated={vi.fn()} />);

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    expect(screen.getByText(/Open this from an appointment/i)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /Select a service/i })).toBeDisabled();
  });

  it("excludes non-tooth scoped services from the quick pick", async () => {
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick patientId="patient-1" toothNumbers={["16"]} onCreated={vi.fn()} />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await user.click(screen.getByRole("combobox", { name: /Select a service/i }));
    await waitFor(() => expect(screen.getByRole("option", { name: /Filling/i })).toBeInTheDocument());
    expect(screen.queryByRole("option", { name: /Full mouth scaling/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Exam/i })).not.toBeInTheDocument();
  });

  it("allows only one create request while the first is pending", async () => {
    const user = userEvent.setup();
    let resolveCreate!: (value: { id: string }) => void;
    mockCreatePatientTreatment.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );

    wrap(
      <ClinicalServiceQuickPick
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    const combo = screen.getByRole("combobox", { name: /Select a service/i });
    expect(combo).toBeDisabled();
    expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1);
    resolveCreate({ id: "t-new" });
    await waitFor(() => expect(combo).not.toBeDisabled());
  });

  it("shows duplicate warning instead of creating immediately", async () => {
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        patientId="patient-1"
        toothNumbers={["16"]}
        patientTreatments={[
          {
            id: "existing-t",
            patient_id: "patient-1",
            treatment_template_id: "svc-clinical",
            agreed_price: 120,
            clinical_status: "planned",
            financial_status: "unpaid",
            consent_status: "not_required",
            treatment_type: "original",
            priority: "routine",
            teeth: [{ tooth_number: "16", status: "planned", price: 120 }],
          },
        ]}
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    expect(screen.getByTestId("duplicate-treatment-warning")).toBeInTheDocument();
    expect(mockCreatePatientTreatment).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Add anyway/i }));
    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1));
  });

  it("hides tooth status actions for receptionist", () => {
    roleState.role = "receptionist";
    wrap(
      <TreatmentToothInlineRow
        patientId="patient-1"
        treatmentId="t-1"
        toothNumber="16"
        toothRowId="row-1"
        serviceLabel="Filling"
        status="planned"
        price={100}
      />
    );

    expect(screen.queryByRole("button", { name: /Start/i })).not.toBeInTheDocument();
  });

  it("locks price input when the tooth is done", () => {
    wrap(
      <TreatmentToothInlineRow
        patientId="patient-1"
        treatmentId="t-1"
        toothNumber="16"
        toothRowId="row-1"
        serviceLabel="Filling"
        status="done"
        price={100}
      />
    );

    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reprice/i })).not.toBeInTheDocument();
    expect(screen.getByText("$100")).toBeInTheDocument();
  });

  it("opens a service picker when a tooth is clicked during record treatment", async () => {
    const user = userEvent.setup();
    wrap(
      <MedicalRecordPanel
        patientId="patient-1"
        teethByNumber={{}}
        appointmentId="appt-1"
        onRefresh={vi.fn()}
      />
    );

    expect(screen.queryByTestId("tooth-service-popover")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("record-treatment-toggle"));
    await user.hover(screen.getByRole("button", { name: /Tooth 16,/i }));
    expect(screen.queryByTestId("tooth-service-popover")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Tooth 16,/i }));

    expect(await screen.findByTestId("tooth-service-popover")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Service for tooth UR6/i })).toBeInTheDocument();
    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    expect(screen.getByRole("combobox", { name: /Select a service/i })).toBeEnabled();
  });

  it("records the same services on every selected tooth without clearing the service list", async () => {
    const user = userEvent.setup();
    wrap(
      <MedicalRecordPanel
        patientId="patient-1"
        teethByNumber={{}}
        appointmentId="appt-1"
        onRefresh={vi.fn()}
      />
    );

    await user.click(screen.getByTestId("record-treatment-toggle"));
    await user.click(screen.getByRole("button", { name: /Tooth 16,/i }));
    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    await pickComboboxOption(user, /Select a service/i, /Crown/i);
    expect(screen.getByTestId("selected-services")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Tooth 17,/i }));

    expect(screen.getByRole("heading", { name: /Services for 2 teeth/i })).toBeInTheDocument();
    expect(screen.getByTestId("selected-services")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add selected services/i }));

    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(2));
    expect(mockCreatePatientTreatment).toHaveBeenNthCalledWith(1, "patient-1", {
      service_id: "svc-clinical",
      tooth_numbers: ["16", "17"],
      appointment_id: "appt-1",
      agreed_price: 120,
    });
    expect(mockCreatePatientTreatment).toHaveBeenNthCalledWith(2, "patient-1", {
      service_id: "svc-crown",
      tooth_numbers: ["16", "17"],
      appointment_id: "appt-1",
      agreed_price: 400,
    });
  });

  it("creates every selected service on the same tooth", async () => {
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        multiple
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    await pickComboboxOption(user, /Select a service/i, /Crown/i);
    expect(mockCreatePatientTreatment).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Add selected services/i }));

    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(2));
    expect(mockCreatePatientTreatment).toHaveBeenNthCalledWith(1, "patient-1", {
      service_id: "svc-clinical",
      tooth_numbers: ["16"],
      appointment_id: "appt-1",
      agreed_price: 120,
    });
    expect(mockCreatePatientTreatment).toHaveBeenNthCalledWith(2, "patient-1", {
      service_id: "svc-crown",
      tooth_numbers: ["16"],
      appointment_id: "appt-1",
      agreed_price: 400,
    });
  });

  it("shows actual price as read-only when the user cannot change treatment prices", async () => {
    const user = userEvent.setup();
    roleState.role = "receptionist";
    wrap(
      <ClinicalServiceQuickPick
        multiple
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);

    expect(
      screen.queryByRole("spinbutton", { name: /Price Filling/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reprice/i })).not.toBeInTheDocument();
    expect(screen.getAllByText("$120").length).toBeGreaterThanOrEqual(1);
  });

  it("allows editing actual price when the user can change treatment prices", async () => {
    const user = userEvent.setup();
    roleState.role = "doctor";
    wrap(
      <ClinicalServiceQuickPick
        multiple
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);

    expect(screen.queryByRole("button", { name: /Reprice/i })).not.toBeInTheDocument();
    expect(screen.getByText("Actual price")).toBeInTheDocument();
    const actualPrice = screen.getByRole("spinbutton", { name: /Actual price Filling/i });
    expect(actualPrice).toHaveAttribute("step", "50");
    expect(actualPrice).toBeEnabled();
    await user.clear(actualPrice);
    await user.type(actualPrice, "90");
    expect(actualPrice).toHaveValue(90);
  });

  it("sends the edited actual price so the invoice uses that amount", async () => {
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        multiple
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    const actualPrice = screen.getByRole("spinbutton", { name: /Actual price Filling/i });
    await user.clear(actualPrice);
    await user.type(actualPrice, "90");
    await user.click(screen.getByRole("button", { name: /Add selected services/i }));

    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1));
    expect(mockCreatePatientTreatment).toHaveBeenCalledWith("patient-1", {
      service_id: "svc-clinical",
      tooth_numbers: ["16"],
      appointment_id: "appt-1",
      agreed_price: 90,
    });
  });

  it("adds a whole-mouth service with no tooth selected and without tooth_numbers", async () => {
    const user = userEvent.setup();
    wrap(<MedicalRecordPanel patientId="patient-1" teethByNumber={{}} onRefresh={vi.fn()} />);

    expect(screen.queryByTestId("tooth-service-popover")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("whole-mouth-service-toggle"));
    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Full mouth scaling/i);
    expect(screen.getByTestId("whole-mouth-confirm")).toBeInTheDocument();
    await user.click(screen.getByTestId("whole-mouth-add"));

    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1));
    const payload = mockCreatePatientTreatment.mock.calls[0][1] as Record<string, unknown>;
    expect(mockCreatePatientTreatment).toHaveBeenCalledWith(
      "patient-1",
      expect.objectContaining({
        treatment_template_id: "svc-scaling",
        agreed_price: 300,
      })
    );
    expect(payload).not.toHaveProperty("tooth_numbers");
    expect(payload).not.toHaveProperty("dentist_id");
    expect(payload).not.toHaveProperty("doctor_id");
  });

  it("creates a selected service and its note, then shows the note on that procedure card", async () => {
    notePerms.view = true;
    notePerms.create = true;
    mockCreatePatientTreatment.mockResolvedValue({
      id: "treatment-1",
      teeth: [{ id: "row-filling", tooth_number: "16", status: "planned", price: 120 }],
    });
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    render(
      <QueryClientProvider client={client}>
        <ClinicalServiceQuickPick
          multiple
          allowToothNotes
          patientId="patient-1"
          toothNumbers={["16"]}
          appointmentId="appt-1"
        />
      </QueryClientProvider>
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    await user.type(screen.getByRole("textbox", { name: "Note (optional) Filling" }), "Watch the margin");
    await user.click(screen.getByRole("button", { name: /Add selected services/i }));

    await waitFor(() => expect(mockCreateToothNote).toHaveBeenCalledTimes(1));
    expect(mockCreatePatientTreatment).toHaveBeenCalledWith("patient-1", {
      service_id: "svc-clinical",
      tooth_numbers: ["16"],
      appointment_id: "appt-1",
      agreed_price: 120,
    });
    expect(mockCreateToothNote).toHaveBeenCalledWith("patient-1", {
      patient_treatment_tooth_id: "row-filling",
      body: "Watch the margin",
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.patients.toothNotes("patient-1"),
    });

    cleanup();
    notePerms.view = true;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToothDetailTimeline
          patientId="patient-1"
          toothNumber="16"
          toothData={{
            state: "planned",
            treatments: [
              {
                id: "treatment-1",
                tooth_row_id: "row-filling",
                service_name_en: "Filling",
                service_name_ar: "حشو",
                status: "planned",
                price: "120.00",
              },
            ],
          }}
          toothNotes={[
            {
              id: "note-1",
              patient_treatment_tooth_id: "row-filling",
              tooth_number: "16",
              body: "Watch the margin",
              created_by: { id: "d1", name: "Dr One" },
              created_at: "2026-10-28T10:00:00.000Z",
              can_delete: false,
            },
          ]}
        />
      </QueryClientProvider>
    );

    const card = screen.getByText("Filling").closest("li");
    expect(card).toBeTruthy();
    expect(within(card as HTMLElement).getByText("Watch the margin")).toBeInTheDocument();
  });

  it("does not create a note when the selected service note is empty", async () => {
    notePerms.create = true;
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        multiple
        allowToothNotes
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    await user.type(screen.getByRole("textbox", { name: "Note (optional) Filling" }), "   ");
    await user.click(screen.getByRole("button", { name: /Add selected services/i }));

    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1));
    expect(mockCreateToothNote).not.toHaveBeenCalled();
  });

  it("warns and removes the pick when the note fails after the treatment is created", async () => {
    notePerms.create = true;
    mockCreatePatientTreatment.mockResolvedValue({
      id: "treatment-1",
      teeth: [{ id: "row-filling", tooth_number: "16", status: "planned", price: 120 }],
    });
    mockCreateToothNote.mockRejectedValue(new Error("Could not save note"));
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        multiple
        allowToothNotes
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    await user.type(screen.getByRole("textbox", { name: "Note (optional) Filling" }), "Keep trying");
    await user.click(screen.getByRole("button", { name: /Add selected services/i }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Filling was added, but the note was not saved. You can add it from the procedure card."
    );
    expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("selected-services")).not.toBeInTheDocument();
  });

  it("hides the note field without toothRecord:create and on other quick picks", async () => {
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        multiple
        allowToothNotes
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
      />
    );
    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    expect(screen.queryByRole("textbox", { name: /Note \(optional\)/i })).not.toBeInTheDocument();

    cleanup();
    notePerms.create = true;
    wrap(
      <ClinicalServiceQuickPick
        multiple
        patientId="patient-1"
        toothNumbers={["16"]}
        appointmentId="appt-1"
      />
    );
    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    expect(screen.queryByRole("textbox", { name: /Note \(optional\)/i })).not.toBeInTheDocument();
  });

  it("hides the whole-mouth button when the role cannot create treatments", () => {
    roleState.role = null;
    wrap(<MedicalRecordPanel patientId="patient-1" teethByNumber={{}} />);
    expect(screen.queryByTestId("whole-mouth-service-toggle")).not.toBeInTheDocument();
  });

  it("explains how to add whole-mouth services when none are active", async () => {
    mockListActive.mockResolvedValue([
      {
        id: "svc-clinical",
        name_en: "Filling",
        name_ar: "حشو",
        category: "medical",
        scope: "tooth",
        default_price: 120,
        estimated_duration_minutes: 30,
        is_active: true,
      },
    ]);
    const user = userEvent.setup();
    wrap(<MedicalRecordPanel patientId="patient-1" teethByNumber={{}} />);
    await user.click(screen.getByTestId("whole-mouth-service-toggle"));
    expect(await screen.findByTestId("whole-mouth-empty")).toHaveTextContent(/Applies to: Whole mouth/i);
  });

  it("saves a different note for each selected tooth and skips empty ones", async () => {
    notePerms.create = true;
    mockCreatePatientTreatment.mockResolvedValue({
      id: "treatment-1",
      teeth: [
        { id: "row-16", tooth_number: "16", status: "planned", price: 120 },
        { id: "row-17", tooth_number: "17", status: "planned", price: 120 },
        { id: "row-26", tooth_number: "26", status: "planned", price: 120 },
      ],
    });
    const user = userEvent.setup();
    wrap(
      <ClinicalServiceQuickPick
        multiple
        allowToothNotes
        patientId="patient-1"
        toothNumbers={["16", "17", "26"]}
        appointmentId="appt-1"
      />
    );

    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    const notes = within(screen.getByTestId("per-tooth-notes")).getAllByRole("textbox");
    expect(notes).toHaveLength(3);
    await user.type(notes[0], "Deep caries");
    await user.type(notes[2], "Sensitive");
    await user.click(screen.getByRole("button", { name: /Add selected services to 3 teeth/i }));

    await waitFor(() => expect(mockCreateToothNote).toHaveBeenCalledTimes(2));
    expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1);
    expect(mockCreateToothNote).toHaveBeenCalledWith("patient-1", {
      patient_treatment_tooth_id: "row-16",
      body: "Deep caries",
    });
    expect(mockCreateToothNote).toHaveBeenCalledWith("patient-1", {
      patient_treatment_tooth_id: "row-26",
      body: "Sensitive",
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows every tooth added in the record session with its own Start button", async () => {
    mockCreatePatientTreatment.mockResolvedValue({
      id: "treatment-1",
      teeth: [
        { id: "row-16", tooth_number: "16", status: "planned", price: 120 },
        { id: "row-17", tooth_number: "17", status: "planned", price: 120 },
      ],
    });
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const panel = (teethByNumber: React.ComponentProps<typeof MedicalRecordPanel>["teethByNumber"]) => (
      <QueryClientProvider client={client}>
        <MedicalRecordPanel
          patientId="patient-1"
          teethByNumber={teethByNumber}
          appointmentId="appt-1"
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>
    );
    const view = render(panel({}));

    await user.click(screen.getByTestId("record-treatment-toggle"));
    await user.click(screen.getByRole("button", { name: /Tooth 16,/i }));
    await user.click(screen.getByRole("button", { name: /Tooth 17,/i }));
    await waitFor(() => expect(mockListActive).toHaveBeenCalled());
    await pickComboboxOption(user, /Select a service/i, /Filling/i);
    await user.click(screen.getByRole("button", { name: /Add selected services to 2 teeth/i }));
    await waitFor(() => expect(mockCreatePatientTreatment).toHaveBeenCalledTimes(1));

    const row = (toothRowId: string) => ({
      id: "treatment-1",
      tooth_row_id: toothRowId,
      service_name_en: "Filling",
      service_name_ar: "حشو",
      status: "planned" as const,
      price: "120.00",
    });
    view.rerender(
      panel({
        "16": { state: "planned", treatments: [row("row-16")] },
        "17": { state: "planned", treatments: [row("row-17")] },
      })
    );

    const section = await screen.findByTestId("just-added-teeth");
    for (const tooth of ["16", "17"]) {
      const group = within(section).getByTestId(`just-added-tooth-${tooth}`);
      expect(within(group).getByText("Filling")).toBeInTheDocument();
      expect(within(group).getByRole("button", { name: "Start" })).toBeInTheDocument();
    }

    await user.click(screen.getByTestId("record-treatment-toggle"));
    expect(screen.queryByTestId("just-added-teeth")).not.toBeInTheDocument();
  }, 15000);

  it("keeps a still-selected tooth in view after removing another tooth chip", async () => {
    const user = userEvent.setup();
    wrap(
      <MedicalRecordPanel
        patientId="patient-1"
        teethByNumber={{}}
        appointmentId="appt-1"
        onRefresh={vi.fn()}
      />
    );

    await user.click(screen.getByTestId("record-treatment-toggle"));
    await user.click(screen.getByRole("button", { name: /Tooth 16,/i }));
    await user.click(screen.getByRole("button", { name: /Tooth 17,/i }));
    await user.click(screen.getByRole("button", { name: /Remove tooth UR7/i }));

    expect(screen.getByRole("heading", { name: /Selected Tooth UR6/i })).toBeInTheDocument();
  });
});
