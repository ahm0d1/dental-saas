import { describe, expect, it } from "vitest";
import {
  PRINT_SCALE,
  SHEET_WIDTH_PX,
  isContentLayout,
  isSlot,
  layoutToStyle,
  prescriptionDateParts,
  slotToStyle,
} from "./prescriptionSheetLayout";

describe("PRINT_SCALE", () => {
  it("fits the sheet width onto the 148mm A5 edge", () => {
    expect(PRINT_SCALE).toBeCloseTo(0.7045, 4);
    expect(PRINT_SCALE).toBe((148 / 25.4 * 96) / SHEET_WIDTH_PX);
  });
});

describe("layoutToStyle", () => {
  it("maps layout percentages onto the content box", () => {
    expect(layoutToStyle({ top: 10, left: 5, width: 90, height: 80 })).toEqual({
      position: "absolute",
      top: "10%",
      left: "5%",
      width: "90%",
      height: "80%",
    });
  });

  it("keeps 0 and 100 as percentages", () => {
    expect(layoutToStyle({ top: 0, left: 0, width: 100, height: 100 })).toEqual({
      position: "absolute",
      top: "0%",
      left: "0%",
      width: "100%",
      height: "100%",
    });
  });
});

describe("isSlot", () => {
  it("accepts a slot that stays inside the sheet", () => {
    expect(isSlot({ top: 8, left: 12, width: 40 })).toBe(true);
  });

  it("rejects a slot that is missing width", () => {
    expect(isSlot({ top: 8, left: 12 })).toBe(false);
  });

  it("rejects a slot whose left and width pass 100", () => {
    expect(isSlot({ top: 8, left: 70, width: 40 })).toBe(false);
  });

  it("rejects a non-number", () => {
    expect(isSlot({ top: "8", left: 12, width: 40 })).toBe(false);
  });
});

describe("slotToStyle", () => {
  it("maps a slot to an absolute box without a height", () => {
    expect(slotToStyle({ top: 8, left: 12, width: 40 })).toEqual({
      position: "absolute",
      top: "8%",
      left: "12%",
      width: "40%",
      whiteSpace: "nowrap",
      overflow: "hidden",
      lineHeight: 1,
    });
  });
});

describe("prescriptionDateParts", () => {
  it("zero-pads the local day and month with Latin digits", () => {
    expect(prescriptionDateParts("2026-03-07T12:00:00")).toEqual({
      day: "07",
      month: "03",
      year: "2026",
    });
  });

  it("returns null for an invalid date", () => {
    expect(prescriptionDateParts("not-a-date")).toBeNull();
  });

  it("returns null for an empty date", () => {
    expect(prescriptionDateParts("")).toBeNull();
    expect(prescriptionDateParts(null)).toBeNull();
  });
});

describe("isContentLayout", () => {
  it("stays true when name and date slots are also present", () => {
    expect(
      isContentLayout({
        top: 10,
        left: 5,
        width: 80,
        height: 70,
        name: { top: 8, left: 10, width: 30 },
        date: { top: 8, left: 50, width: 30 },
      })
    ).toBe(true);
  });
});
