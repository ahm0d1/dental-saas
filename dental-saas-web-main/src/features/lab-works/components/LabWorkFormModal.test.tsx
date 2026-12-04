import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LabWorkFormModal } from "./LabWorkFormModal";

const { getLabWorkTypes, createLabWorkType } = vi.hoisted(() => ({
  getLabWorkTypes: vi.fn(),
  createLabWorkType: vi.fn(),
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/icons", () => ({
  PlusIcon: (props: React.SVGProps<SVGSVGElement>) => <svg {...props} />,
  CloseIcon: (props: React.SVGProps<SVGSVGElement>) => <svg {...props} />,
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en",
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
  useCan: () => true,
}));

vi.mock("@/features/clinic/hours/useClinicHours", () => ({
  useClinicHours: () => ({ timezone: "Africa/Cairo" }),
}));

vi.mock("@/features/appointments/components/PatientSelect", () => ({
  PatientSelect: () => <select aria-label="Patient" />,
}));

vi.mock("../api/labsApi", () => ({
  labsApi: {
    getLabs: () => Promise.resolve({ items: [] }),
  },
}));

vi.mock("../api/labWorksApi", () => ({
  labWorksApi: {},
}));

vi.mock("../api/labWorkTypesApi", () => ({
  labWorkTypesApi: {
    getLabWorkTypes: () => getLabWorkTypes(),
    createLabWorkType: (name: string) => createLabWorkType(name),
    deleteLabWorkType: vi.fn(),
  },
}));

describe("LabWorkFormModal work names", () => {
  beforeEach(() => {
    getLabWorkTypes.mockResolvedValue([]);
    createLabWorkType.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("saves an arabic or english work name and adds it to the list", async () => {
    createLabWorkType.mockResolvedValue({ id: "type-1", name: "تاج زركونيا" });
    const user = userEvent.setup();

    render(<LabWorkFormModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: "Add work" }));

    const addDialog = screen.getByRole("heading", { name: "Add a work name" }).closest("[role='dialog']");
    expect(addDialog).not.toBeNull();
    const dialog = within(addDialog as HTMLElement);

    await user.type(dialog.getByPlaceholderText("Arabic or English"), "تاج زركونيا");
    await user.click(dialog.getByRole("button", { name: "Save" }));

    expect(createLabWorkType).toHaveBeenCalledWith("تاج زركونيا");
    expect(await screen.findByRole("button", { name: "تاج زركونيا" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e.g. Zirconia crown")).toHaveValue("تاج زركونيا");
  });
});
