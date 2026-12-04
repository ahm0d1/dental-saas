import {
  isContentLayout,
  isSlot,
  type PrescriptionContentLayout,
  type PrescriptionSlot,
} from "@/features/prescriptions/utils/prescriptionSheetLayout";

export const DEFAULT_CONTENT = { top: 40, left: 9, width: 82, height: 47 };
export const DEFAULT_NAME_SLOT: PrescriptionSlot = { top: 30, left: 20, width: 40 };
export const DEFAULT_DATE_SLOT: PrescriptionSlot = { top: 30, left: 62, width: 28 };

const RANGE_MESSAGE = "range";
const INSIDE_MESSAGE = "inside";

export interface TemplateSlotForm extends PrescriptionSlot {
  enabled: boolean;
}

export interface TemplateForm {
  top: number;
  left: number;
  width: number;
  height: number;
  name: TemplateSlotForm;
  date: TemplateSlotForm;
}

export function validateTemplateForm(form: TemplateForm): Record<string, string> {
  const errors: Record<string, string> = {};

  checkRange(errors, "layout.top", form.top);
  checkRange(errors, "layout.left", form.left);
  checkRange(errors, "layout.width", form.width);
  checkRange(errors, "layout.height", form.height);

  if (inRange(form.left) && inRange(form.width) && form.left + form.width > 100) {
    errors["layout.width"] = INSIDE_MESSAGE;
  }
  if (inRange(form.top) && inRange(form.height) && form.top + form.height > 100) {
    errors["layout.height"] = INSIDE_MESSAGE;
  }

  checkSlot(errors, "name", form.name);
  checkSlot(errors, "date", form.date);

  return errors;
}

export function layoutFromForm(form: TemplateForm): PrescriptionContentLayout {
  const layout: PrescriptionContentLayout = {
    top: form.top,
    left: form.left,
    width: form.width,
    height: form.height,
  };
  if (form.name.enabled) {
    layout.name = { top: form.name.top, left: form.name.left, width: form.name.width };
  }
  if (form.date.enabled) {
    layout.date = { top: form.date.top, left: form.date.left, width: form.date.width };
  }
  return layout;
}

export function buildTemplateFormData(form: TemplateForm, letterhead: File | null): FormData {
  const body = new FormData();
  body.append("_method", "PUT");
  body.append("layout", JSON.stringify(layoutFromForm(form)));
  if (letterhead) body.append("letterhead", letterhead);
  return body;
}

export function formFromLayout(layout: unknown): TemplateForm {
  const content = isContentLayout(layout) ? layout : null;
  return {
    top: content?.top ?? DEFAULT_CONTENT.top,
    left: content?.left ?? DEFAULT_CONTENT.left,
    width: content?.width ?? DEFAULT_CONTENT.width,
    height: content?.height ?? DEFAULT_CONTENT.height,
    name: slotForm(content ? content.name : null, DEFAULT_NAME_SLOT),
    date: slotForm(content ? content.date : null, DEFAULT_DATE_SLOT),
  };
}

function slotForm(value: unknown, fallback: PrescriptionSlot): TemplateSlotForm {
  if (!isSlot(value)) return { enabled: false, ...fallback };
  return { enabled: true, top: value.top, left: value.left, width: value.width };
}

function checkSlot(errors: Record<string, string>, slot: "name" | "date", value: TemplateSlotForm): void {
  if (!value.enabled) return;
  const prefix = `layout.${slot}`;
  checkRange(errors, `${prefix}.top`, value.top);
  checkRange(errors, `${prefix}.left`, value.left);
  checkRange(errors, `${prefix}.width`, value.width);
  if (inRange(value.left) && inRange(value.width) && value.left + value.width > 100) {
    errors[`${prefix}.width`] = INSIDE_MESSAGE;
  }
}

function checkRange(errors: Record<string, string>, key: string, value: number): void {
  if (!inRange(value)) errors[key] = RANGE_MESSAGE;
}

function inRange(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}
