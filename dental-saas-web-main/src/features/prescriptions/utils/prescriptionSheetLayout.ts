import type { CSSProperties } from "react";

export interface PrescriptionSlot {
  top: number;
  left: number;
  width: number;
}

export interface PrescriptionContentLayout {
  top: number;
  left: number;
  width: number;
  height: number;
  name?: unknown;
  date?: unknown;
}

/** Fixed sheet width. 794px is the usual A4 width at 96dpi. */
export const SHEET_WIDTH_PX = 794;

/** Scale the 794px sheet onto the 148mm A5 width at 96dpi. */
export const PRINT_SCALE = (148 / 25.4 * 96) / SHEET_WIDTH_PX;

/** ISO A5 portrait (210mm / 148mm), used when the clinic has no letterhead. */
export const A5_PORTRAIT_RATIO = 210 / 148;

export const PLAIN_SHEET_LAYOUT: PrescriptionContentLayout = {
  top: 9,
  left: 7,
  width: 86,
  height: 84,
};

export const LETTERHEAD_FALLBACK_LAYOUT: PrescriptionContentLayout = {
  top: 18,
  left: 8,
  width: 84,
  height: 70,
};

export const MAX_FONT_SHRINK_STEPS = 3;
export const BASE_SHEET_FONT_PX = 16;
export const FONT_SHRINK_STEP_PX = 2;

export interface PrescriptionBoxStyle {
  position: "absolute";
  top: string;
  left: string;
  width: string;
  height: string;
}

/** Map letterhead layout percentages onto the sheet. Values are already percents, not pixels. */
export function layoutToStyle(layout: PrescriptionContentLayout): PrescriptionBoxStyle {
  return {
    position: "absolute",
    top: `${layout.top}%`,
    left: `${layout.left}%`,
    width: `${layout.width}%`,
    height: `${layout.height}%`,
  };
}

export function plainSheetHeightPx(width = SHEET_WIDTH_PX): number {
  return Math.round(width * A5_PORTRAIT_RATIO);
}

export function letterheadSheetHeightPx(
  naturalWidth: number,
  naturalHeight: number,
  width = SHEET_WIDTH_PX
): number {
  if (naturalWidth <= 0 || naturalHeight <= 0) return plainSheetHeightPx(width);
  return Math.round((width * naturalHeight) / naturalWidth);
}

export function sheetFontPx(step: number): number {
  const clamped = Math.min(MAX_FONT_SHRINK_STEPS, Math.max(0, Math.floor(step)));
  return BASE_SHEET_FONT_PX - clamped * FONT_SHRINK_STEP_PX;
}

export function isContentLayout(value: unknown): value is PrescriptionContentLayout {
  if (!value || typeof value !== "object") return false;
  const layout = value as Partial<PrescriptionContentLayout>;
  return [layout.top, layout.left, layout.width, layout.height].every(
    (part) => typeof part === "number" && Number.isFinite(part)
  );
}

function isPercent(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function isSlot(value: unknown): value is PrescriptionSlot {
  if (!value || typeof value !== "object") return false;
  const slot = value as Partial<PrescriptionSlot>;
  return (
    isPercent(slot.top) &&
    isPercent(slot.left) &&
    isPercent(slot.width) &&
    slot.left + slot.width <= 100
  );
}

export function slotToStyle(slot: PrescriptionSlot): CSSProperties {
  return {
    position: "absolute",
    top: `${slot.top}%`,
    left: `${slot.left}%`,
    width: `${slot.width}%`,
    whiteSpace: "nowrap",
    overflow: "hidden",
    lineHeight: 1,
  };
}

export function prescriptionDateParts(
  iso: string | null | undefined
): { day: string; month: string; year: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    day: pad(date.getDate()),
    month: pad(date.getMonth() + 1),
    year: String(date.getFullYear()),
  };
}
