import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { medicinesApi } from "./medicinesApi";
import { MedicineFormModal } from "../components/MedicineFormModal";

const { getPaginated, postWithStatus } = vi.hoisted(() => ({
  getPaginated: vi.fn(),
  postWithStatus: vi.fn(),
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }),
}));

vi.mock("@/lib/api", () => ({
  apiClient: {
    getPaginated: (...args: unknown[]) => getPaginated(...args),
    postWithStatus: (...args: unknown[]) => postWithStatus(...args),
  },
}));

describe("medicines API payloads", () => {
  beforeEach(() => {
    getPaginated.mockReset();
    getPaginated.mockResolvedValue({ items: [], meta: null });
    postWithStatus.mockReset();
    postWithStatus.mockResolvedValue({ data: { id: "med-1" }, status: 201 });
  });

  afterEach(() => {
    cleanup();
  });

  it("sends is_active as 1 or 0 on the list request", async () => {
    await medicinesApi.getMedicines({
      page: 1,
      per_page: 15,
      search: undefined,
      is_active: true,
    });
    await medicinesApi.getMedicines({
      page: 1,
      per_page: 15,
      is_active: false,
    });

    expect(getPaginated).toHaveBeenNthCalledWith(1, "/medicines", {
      page: 1,
      per_page: 15,
      search: undefined,
      is_active: 1,
    });
    expect(getPaginated).toHaveBeenNthCalledWith(2, "/medicines", {
      page: 1,
      per_page: 15,
      is_active: 0,
    });
  });

  it("posts a create body that matches the store rules", async () => {
    const user = userEvent.setup();
    render(<MedicineFormModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);

    await user.type(screen.getByPlaceholderText("e.g. Amoxicillin"), "  Amoxicillin  ");
    await user.type(screen.getByPlaceholderText("e.g. 500 mg"), "500 mg");
    await user.click(screen.getByRole("button", { name: "Add medicine" }));

    expect(postWithStatus).toHaveBeenCalledWith("/medicines", {
      name: "Amoxicillin",
      default_dose: "500 mg",
      default_frequency: null,
      default_duration: null,
      default_instructions: null,
    });
    const body = postWithStatus.mock.calls[0][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("is_active");
    expect(typeof body.name).toBe("string");
    for (const field of ["default_dose", "default_frequency", "default_duration", "default_instructions"]) {
      const value = body[field];
      expect(value === null || typeof value === "string").toBe(true);
    }
  });
});
