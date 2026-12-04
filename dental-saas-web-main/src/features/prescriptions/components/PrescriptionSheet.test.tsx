import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Prescription } from "@/types";
import { PrescriptionTemplate } from "../api/prescriptionsApi";
import {
  PLAIN_SHEET_LAYOUT,
  SHEET_WIDTH_PX,
  plainSheetHeightPx,
  prescriptionDateParts,
} from "../utils/prescriptionSheetLayout";
import { PrescriptionSheet } from "./PrescriptionSheet";

const prescription: Prescription = {
  id: "rx-1",
  patient_id: "p-1",
  doctor_id: "doc-1",
  doctor_name: "Dr Ada",
  appointment_id: null,
  notes: "Review in one week",
  items: [
    {
      id: "item-1",
      medicine_id: "med-1",
      name: "Amoxicillin",
      dose: "  ",
      frequency: "3 times a day",
      duration: "",
      instructions: null,
      sort_order: 0,
    },
    {
      id: "item-2",
      medicine_id: null,
      name: "Salt rinse",
      dose: null,
      frequency: null,
      duration: null,
      instructions: null,
      sort_order: 1,
    },
  ],
  created_at: "2026-10-27T10:00:00.000Z",
};

afterEach(() => {
  cleanup();
});

describe("PrescriptionSheet without a letterhead", () => {
  it("renders a plain A5 sheet with the prescription text", () => {
    render(
      <PrescriptionSheet
        prescription={prescription}
        template={null}
        patientName="Lina Nasser"
        doctorName="Dr Ada"
        dateLabel="27 Oct 2026"
        title="Prescription"
        notesLabel="Notes"
      />
    );

    const sheet = screen.getByRole("document", { name: "Prescription" });
    expect(sheet).toHaveAttribute("data-variant", "plain");
    expect(sheet.querySelector("img")).toBeNull();
    expect(sheet.style.width).toBe(`${SHEET_WIDTH_PX}px`);
    expect(sheet.style.height).toBe(`${plainSheetHeightPx()}px`);
    expect(sheet.style.backgroundColor.replace(/\s/g, "").toLowerCase()).toMatch(/#ffffff|rgb\(255,255,255\)/);
    expect(sheet.style.fontFamily.toLowerCase()).toContain("cairo");
    expect(plainSheetHeightPx()).toBeGreaterThan(SHEET_WIDTH_PX);

    expect(screen.getByText("Prescription")).toBeInTheDocument();
    expect(screen.getByText("27 Oct 2026")).toHaveAttribute("dir", "auto");
    expect(screen.getByText("Lina Nasser")).toHaveAttribute("dir", "auto");
    expect(screen.getByText("Amoxicillin")).toHaveAttribute("dir", "auto");
    const frequency = screen.getByText("3 times a day");
    expect(frequency.tagName).toBe("BDI");
    expect(frequency.parentElement).toHaveTextContent("التكرار: 3 times a day");
    expect(screen.queryByText("الجرعة:")).not.toBeInTheDocument();
    expect(screen.queryByText("المدة:")).not.toBeInTheDocument();
    expect(screen.queryByText("التعليمات:")).not.toBeInTheDocument();
    expect(screen.getByText("Salt rinse")).toBeInTheDocument();
    expect(screen.getByText("Review in one week")).toHaveAttribute("dir", "auto");
    expect(screen.getByText("Dr Ada")).toBeInTheDocument();

    const box = screen.getByTestId("prescription-content");
    expect(box.style.position).toBe("absolute");
    expect(box.style.top).toBe(`${PLAIN_SHEET_LAYOUT.top}%`);
    expect(box.style.left).toBe(`${PLAIN_SHEET_LAYOUT.left}%`);
    expect(box.style.width).toBe(`${PLAIN_SHEET_LAYOUT.width}%`);
    expect(box.style.height).toBe(`${PLAIN_SHEET_LAYOUT.height}%`);
    expect(box.style.overflow).toBe("hidden");
    expect(box).toContainElement(screen.getByText("Lina Nasser"));
    expect(box).toContainElement(screen.getByText("27 Oct 2026"));
  });

  it("labels filled item fields in Arabic and skips empty ones", () => {
    const labeled: Prescription = {
      ...prescription,
      items: [
        {
          id: "full",
          medicine_id: null,
          name: "Amoxicillin",
          dose: "500 mg",
          frequency: "3 times a day",
          duration: "5 أيام",
          instructions: "بعد الأكل",
          sort_order: 0,
        },
        {
          id: "frequency-only",
          medicine_id: null,
          name: "Ibuprofen",
          dose: " ",
          frequency: "3 times a day",
          duration: null,
          instructions: "",
          sort_order: 1,
        },
        {
          id: "name-only",
          medicine_id: null,
          name: "Salt rinse",
          dose: null,
          frequency: null,
          duration: null,
          instructions: null,
          sort_order: 2,
        },
      ],
    };

    render(
      <PrescriptionSheet
        prescription={labeled}
        template={null}
        patientName="Lina Nasser"
        doctorName="Dr Ada"
        dateLabel="27 Oct 2026"
        title="Prescription"
        notesLabel="Notes"
      />
    );

    const rows = screen.getAllByRole("listitem");
    const full = within(rows[0]);
    for (const value of ["500 mg", "3 times a day", "5 أيام", "بعد الأكل"]) {
      expect(full.getByText(value).tagName).toBe("BDI");
    }
    expect(rows[0]).toHaveTextContent("الجرعة: 500 mg · التكرار: 3 times a day · المدة: 5 أيام");
    expect(rows[0]).toHaveTextContent("التعليمات: بعد الأكل");

    const frequencyOnly = within(rows[1]);
    expect(frequencyOnly.getByText("3 times a day").tagName).toBe("BDI");
    expect(rows[1]).toHaveTextContent("التكرار: 3 times a day");
    expect(rows[1].textContent).not.toContain("الجرعة");
    expect(rows[1].textContent).not.toContain("المدة");
    expect(rows[1].textContent).not.toContain("التعليمات");

    expect(rows[2]).toHaveTextContent("Salt rinse");
    expect(rows[2].textContent?.replace("Salt rinse", "").trim()).toBe("");
  });
});

const letterheadLayout = {
  top: 20,
  left: 10,
  width: 70,
  height: 60,
};

const letterhead: PrescriptionTemplate = {
  temporary_url: "https://example.com/letterhead.png",
  layout: letterheadLayout,
};

describe("PrescriptionSheet letterhead slots", () => {
  it("places the name and date parts outside the content box", () => {
    const dateIso = "2026-03-07T12:00:00";
    const parts = prescriptionDateParts(dateIso);
    render(
      <PrescriptionSheet
        prescription={prescription}
        template={{
          ...letterhead,
          layout: {
            ...letterheadLayout,
            name: { top: 8, left: 12, width: 40 },
            date: { top: 8, left: 55, width: 30 },
          },
        }}
        patientName="Lina Nasser"
        doctorName="Dr Ada"
        dateLabel="27 Oct 2026"
        dateIso={dateIso}
        title="Prescription"
        notesLabel="Notes"
      />
    );

    const box = screen.getByTestId("prescription-content");
    const name = screen.getByTestId("prescription-name-slot");
    const date = screen.getByTestId("prescription-date-slot");

    expect(name).toHaveTextContent("Lina Nasser");
    expect(box).not.toContainElement(name);
    expect(screen.queryByText("27 Oct 2026")).not.toBeInTheDocument();
    expect(date).toHaveStyle({ direction: "ltr" });
    expect(date).toHaveAttribute("dir", "ltr");
    expect(box).not.toContainElement(date);
    expect(parts).not.toBeNull();
    for (const part of [parts!.day, parts!.month, parts!.year]) {
      expect(date).toContainElement(screen.getByText(part));
    }
    expect(date.querySelectorAll("span")).toHaveLength(3);
    expect(screen.queryByText("Dr Ada")).not.toBeInTheDocument();
  });

  it("keeps the name and date label inside the content box when there are no slots", () => {
    render(
      <PrescriptionSheet
        prescription={prescription}
        template={letterhead}
        patientName="Lina Nasser"
        doctorName="Dr Ada"
        dateLabel="27 Oct 2026"
        dateIso="2026-03-07T12:00:00"
        title="Prescription"
        notesLabel="Notes"
      />
    );

    const box = screen.getByTestId("prescription-content");
    expect(screen.queryByTestId("prescription-name-slot")).not.toBeInTheDocument();
    expect(screen.queryByTestId("prescription-date-slot")).not.toBeInTheDocument();
    expect(box).toContainElement(screen.getByText("Lina Nasser"));
    expect(box).toContainElement(screen.getByText("27 Oct 2026"));
    expect(screen.queryByText("Dr Ada")).not.toBeInTheDocument();
  });
});
