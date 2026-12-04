import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/context/ToastContext";
import { plainSheetHeightPx, SHEET_WIDTH_PX } from "@/features/prescriptions/utils/prescriptionSheetLayout";
import { platformApi } from "./api";
import { PrescriptionTemplatePanel } from "./PrescriptionTemplatePanel";

vi.mock("./api", () => ({
  platformApi: {
    prescriptionTemplate: vi.fn(),
    updatePrescriptionTemplate: vi.fn(),
  },
  PlatformApiError: class PlatformApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

beforeAll(() => {
  if (typeof globalThis.ResizeObserver !== "undefined") return;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

describe("PrescriptionTemplatePanel preview", () => {
  it("shows a scaled preview frame and follows the content box before save", async () => {
    vi.mocked(platformApi.prescriptionTemplate).mockResolvedValue({
      temporary_url: "https://cdn.example/letterhead.png",
      layout: { top: 40, left: 9, width: 82, height: 47 },
    });

    const { container } = render(
      <ToastProvider>
        <PrescriptionTemplatePanel clinicId="clinic-1" />
      </ToastProvider>,
    );
    const sheet = await screen.findByRole("document", { name: "Prescription" });
    const frame = container.querySelector("[data-preview-frame]") as HTMLDivElement;
    const scale = 360 / SHEET_WIDTH_PX;

    expect(frame.className).not.toContain("overflow-hidden");
    expect(Number.parseFloat(frame.style.height)).toBeCloseTo(plainSheetHeightPx() * scale, 4);
    expect(sheet.parentElement).toHaveStyle({ position: "absolute", width: `${SHEET_WIDTH_PX}px` });

    fireEvent.change(screen.getAllByRole("spinbutton", { name: "Top" })[0], { target: { value: "12" } });
    expect(screen.getByTestId("prescription-content")).toHaveStyle({ top: "12%" });
  });
});
