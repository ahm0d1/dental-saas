import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { Prescription } from "@/types";
import { PrescriptionViewModal } from "./PrescriptionViewModal";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const { toPng, uploadImage, updatePrescription, deletePrescription, createPrescription } = vi.hoisted(() => ({
  toPng: vi.fn(),
  uploadImage: vi.fn(),
  updatePrescription: vi.fn(),
  deletePrescription: vi.fn(),
  createPrescription: vi.fn(),
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    formatDate: (value: string) => value,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }),
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("html-to-image", () => ({
  toPng: (...args: unknown[]) => toPng(...args),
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

vi.mock("../api/prescriptionsApi", () => ({
  prescriptionsApi: {
    uploadImage: (...args: unknown[]) => uploadImage(...args),
    updatePrescription: (...args: unknown[]) => updatePrescription(...args),
    deletePrescription: (...args: unknown[]) => deletePrescription(...args),
    createPrescription: (...args: unknown[]) => createPrescription(...args),
  },
}));

const prescription: Prescription = {
  id: "rx-1",
  patient_id: "p-1",
  doctor_id: "doc-1",
  doctor_name: "Dr Ada",
  appointment_id: null,
  notes: "After food",
  temporary_url: null,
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

describe("PrescriptionViewModal upload failure", () => {
  beforeEach(() => {
    toPng.mockReset();
    toPng.mockResolvedValue(TINY_PNG);
    uploadImage.mockReset();
    uploadImage.mockRejectedValue(new ApiError("upload failed", 500));
    updatePrescription.mockReset();
    deletePrescription.mockReset();
    createPrescription.mockReset();
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: Promise.resolve() },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("shows a warning and keeps the saved prescription when the image upload fails", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(
      <PrescriptionViewModal
        prescription={prescription}
        patientName="Lina Nasser"
        onClose={onClose}
        autoUpload
        uploadSession={1}
        canUpload
      />
    );

    expect(
      await screen.findByText("The prescription was saved, but the image could not be uploaded.")
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Amoxicillin")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(deletePrescription).not.toHaveBeenCalled();
    expect(updatePrescription).not.toHaveBeenCalled();
    expect(createPrescription).not.toHaveBeenCalled();
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(uploadImage).toHaveBeenCalledWith("rx-1", expect.any(Blob));
    expect((uploadImage.mock.calls[0][1] as Blob).type).toBe("image/png");
    expect(toPng).toHaveBeenCalledWith(screen.getByRole("document"), { pixelRatio: 2 });

    await user.click(screen.getByRole("button", { name: "Retry upload" }));
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
    expect(onClose).not.toHaveBeenCalled();
    expect(deletePrescription).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("prints onto a single A5 page with no page margin", () => {
    render(
      <PrescriptionViewModal
        prescription={prescription}
        patientName="Lina Nasser"
        onClose={vi.fn()}
      />
    );

    const css = document.querySelector("style")?.textContent ?? "";
    expect(css).toContain("size: A5");
    expect(css).toContain("margin: 0");
    expect(css).toContain("display: none !important");
  });
});
