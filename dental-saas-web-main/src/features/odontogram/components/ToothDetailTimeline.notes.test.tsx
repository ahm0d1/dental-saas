import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToothDetailTimeline } from "@/features/odontogram/components/ToothDetailTimeline";
import type { OdontogramToothTreatment, ToothNote } from "@/types";

const perms = vi.hoisted(() => ({ view: true, create: true }));
const mockCreate = vi.hoisted(() => vi.fn());
const mockDelete = vi.hoisted(() => vi.fn());

vi.mock("@/features/odontogram/api/toothNotesApi", () => ({
  toothNotesApi: {
    list: vi.fn(),
    create: (...args: unknown[]) => mockCreate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

vi.mock("@/features/treatments/utils/invalidateAfterTreatmentChange", () => ({
  invalidateAfterTreatmentChange: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en",
    formatDateTime: (value: string) => `dt:${value}`,
    formatDate: (value: string) => value,
    formatCurrency: (n: number) => `$${n}`,
  }),
  useRole: () => ({ role: "doctor" }),
  usePermissions: () => ({ canChangePrice: false }),
  useCan: (action: string) => {
    if (action === "toothRecord:view") return perms.view;
    if (action === "toothRecord:create") return perms.create;
    return false;
  },
}));

function procedure(id: string, rowId: string, name: string): OdontogramToothTreatment {
  return {
    id,
    tooth_row_id: rowId,
    service_name_en: name,
    service_name_ar: name,
    status: "planned",
    price: "100.00",
  };
}

const notes: ToothNote[] = [
  {
    id: "filling-old",
    patient_treatment_tooth_id: "row-filling",
    tooth_number: "16",
    body: "Filling older",
    created_by: { id: "d1", name: "Dr Older" },
    created_at: "2026-10-01T10:00:00.000Z",
    can_delete: false,
  },
  {
    id: "filling-new",
    patient_treatment_tooth_id: "row-filling",
    tooth_number: "16",
    body: "Filling newer",
    created_by: { id: "d2", name: "Dr Newer" },
    created_at: "2026-10-28T10:00:00.000Z",
    can_delete: true,
  },
  {
    id: "crown-note",
    patient_treatment_tooth_id: "row-crown",
    tooth_number: "16",
    body: "Crown only",
    created_by: { id: "d1", name: "Dr Older" },
    created_at: "2026-10-29T10:00:00.000Z",
    can_delete: false,
  },
];

const placeholder = "Write a note about this tooth...";

function renderTimeline(toothNotes: ToothNote[] = notes) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToothDetailTimeline
        patientId="patient-1"
        toothNumber="16"
        toothData={{
          state: "planned",
          treatments: [procedure("tx-filling", "row-filling", "Filling"), procedure("tx-crown", "row-crown", "Crown")],
        }}
        toothNotes={toothNotes}
      />
    </QueryClientProvider>
  );
}

function card(name: string) {
  const row = screen.getByText(name).closest("li");
  if (!row) throw new Error(`Missing card ${name}`);
  return within(row as HTMLElement);
}

describe("Procedure notes", () => {
  beforeEach(() => {
    cleanup();
    perms.view = true;
    perms.create = true;
    mockCreate.mockReset();
    mockCreate.mockResolvedValue({ id: "created-note" });
    mockDelete.mockReset();
  });

  it("keeps each procedure's notes inside its own card, newest first", () => {
    renderTimeline();

    const filling = card("Filling");
    const crown = card("Crown");

    expect(filling.getByText("Filling newer")).toBeInTheDocument();
    expect(filling.getByText("Filling older")).toBeInTheDocument();
    expect(filling.getByText("Dr Newer")).toBeInTheDocument();
    expect(filling.queryByText("Crown only")).not.toBeInTheDocument();
    expect(crown.getByText("Crown only")).toBeInTheDocument();
    expect(crown.queryByText("Filling newer")).not.toBeInTheDocument();

    const bodies = filling.getAllByText(/Filling /).map((node) => node.textContent);
    expect(bodies.indexOf("Filling newer")).toBeLessThan(bodies.indexOf("Filling older"));
    expect(filling.getAllByRole("button", { name: "Delete" })).toHaveLength(1);
    expect(crown.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("adds a note to the selected procedure and cancels the composer", async () => {
    const user = userEvent.setup();
    renderTimeline();
    const filling = card("Filling");

    await user.click(filling.getByRole("button", { name: "+ Add note" }));
    const note = filling.getByPlaceholderText(placeholder);
    expect(filling.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(note, "   ");
    expect(filling.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(note, "Draft");
    await user.click(filling.getByRole("button", { name: "Cancel" }));

    expect(filling.queryByPlaceholderText(placeholder)).not.toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();

    await user.click(filling.getByRole("button", { name: "+ Add note" }));
    await user.type(filling.getByPlaceholderText(placeholder), "  New finding  ");
    await user.click(filling.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith("patient-1", {
        patient_treatment_tooth_id: "row-filling",
        body: "New finding",
      })
    );
    expect(filling.queryByPlaceholderText(placeholder)).not.toBeInTheDocument();
  });

  it("confirms before deleting a note", async () => {
    const user = userEvent.setup();
    mockDelete.mockResolvedValue(undefined);
    renderTimeline();

    await user.click(card("Filling").getByRole("button", { name: "Delete" }));
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Delete this note?")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(mockDelete).not.toHaveBeenCalled();

    await user.click(card("Filling").getByRole("button", { name: "Delete" }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith("filling-new"));
  });

  it("hides notes without toothRecord:view and the composer without toothRecord:create", () => {
    perms.view = false;
    renderTimeline();
    expect(screen.queryByText("Filling newer")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Add note" })).not.toBeInTheDocument();

    cleanup();
    perms.view = true;
    perms.create = false;
    renderTimeline();
    expect(screen.getByText("Filling newer")).toBeInTheDocument();
    expect(screen.getByText("Crown only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Add note" })).not.toBeInTheDocument();
  });

  it("keeps the note text when creating it fails", async () => {
    const user = userEvent.setup();
    mockCreate.mockRejectedValue(new Error("Could not save note"));
    renderTimeline();
    const filling = card("Filling");

    await user.click(filling.getByRole("button", { name: "+ Add note" }));
    const note = filling.getByPlaceholderText(placeholder);
    await user.type(note, "Keep this note");
    await user.click(filling.getByRole("button", { name: "Save" }));

    expect(await filling.findByText("Could not save note")).toBeInTheDocument();
    expect(note).toHaveValue("Keep this note");
  });
});
