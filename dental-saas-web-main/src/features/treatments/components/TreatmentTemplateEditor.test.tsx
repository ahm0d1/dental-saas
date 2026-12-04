import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TreatmentTemplateEditor } from "./TreatmentTemplateEditor";
import { ApiError } from "@/lib/api";

const mockCreateTemplate = vi.fn();
const mockUpdateTemplate = vi.fn();

vi.mock("@/features/treatments/api/treatmentsApi", () => ({
  treatmentTemplatesApi: {
    createTemplate: (...args: unknown[]) => mockCreateTemplate(...args),
    updateTemplate: (...args: unknown[]) => mockUpdateTemplate(...args),
    deleteTemplate: vi.fn(),
  },
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en",
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

describe("TreatmentTemplateEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows 422 message and rolls back draft on save failure", async () => {
    const user = userEvent.setup();
    mockCreateTemplate.mockRejectedValue(
      new ApiError("A service with this name already exists.", 422, { name_en: ["Duplicate name"] })
    );

    render(
      <TreatmentTemplateEditor template={null} onCancel={vi.fn()} onSaved={vi.fn()} />
    );

    const [nameAr, nameEn] = screen.getAllByRole("textbox");

    await user.type(nameAr, "خدمة");
    await user.type(nameEn, "Unique Service");

    await user.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => {
      expect(screen.getByText(/already exists/i)).toBeInTheDocument();
    });

    expect(nameEn).toHaveValue("Unique Service");
    expect(mockCreateTemplate).toHaveBeenCalled();
  });

  it("shows category select for treatment services and hides it for visit services", async () => {
    const user = userEvent.setup();
    render(<TreatmentTemplateEditor template={null} onCancel={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByText(/^Category$/i)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Visit service/i }));
    expect(screen.queryByText(/^Category$/i)).not.toBeInTheDocument();
  });

  it("sends full_mouth scope for whole-mouth treatment services and hides Applies to for visits", async () => {
    const user = userEvent.setup();
    mockCreateTemplate.mockResolvedValue({ id: "svc-1" });
    render(<TreatmentTemplateEditor template={null} onCancel={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByText(/^Applies to$/i)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /A specific tooth/i })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: /Whole mouth/i }));
    const [nameAr, nameEn] = screen.getAllByRole("textbox");
    await user.type(nameAr, "تنظيف");
    await user.type(nameEn, "Cleaning");
    await user.click(screen.getByRole("button", { name: /Save/i }));

    await waitFor(() => expect(mockCreateTemplate).toHaveBeenCalled());
    expect(mockCreateTemplate.mock.calls[0][0]).toEqual(
      expect.objectContaining({ scope: "full_mouth", category: "medical" })
    );

    await user.click(screen.getByRole("radio", { name: /Visit service/i }));
    expect(screen.queryByText(/^Applies to$/i)).not.toBeInTheDocument();
  });
});
