import { Medicine, PrescriptionItem } from "@/types";
import { PrescriptionItemPayload } from "../api/prescriptionsApi";

export const MAX_PRESCRIPTION_ITEMS = 30;

export type DraftPrescriptionItem = {
  key: string;
  medicine_id: string | null;
  name: string;
  dose: string;
  frequency: string;
  duration: string;
  instructions: string;
};

export function draftFromMedicine(medicine: Medicine, key: string): DraftPrescriptionItem {
  return {
    key,
    medicine_id: medicine.id,
    name: medicine.name,
    dose: medicine.default_dose ?? "",
    frequency: medicine.default_frequency ?? "",
    duration: medicine.default_duration ?? "",
    instructions: medicine.default_instructions ?? "",
  };
}

export function draftFromCustomName(name: string, key: string): DraftPrescriptionItem {
  return {
    key,
    medicine_id: null,
    name: name.trim(),
    dose: "",
    frequency: "",
    duration: "",
    instructions: "",
  };
}

export function draftsFromPrescription(items: PrescriptionItem[]): DraftPrescriptionItem[] {
  return [...items]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((item, index) => ({
      key: item.id || `saved-${item.sort_order}-${index}`,
      medicine_id: item.medicine_id,
      name: item.name,
      dose: item.dose ?? "",
      frequency: item.frequency ?? "",
      duration: item.duration ?? "",
      instructions: item.instructions ?? "",
    }));
}

export function appendDraftItem(
  items: DraftPrescriptionItem[],
  next: DraftPrescriptionItem
): DraftPrescriptionItem[] | null {
  if (items.length >= MAX_PRESCRIPTION_ITEMS) return null;
  return [...items, next];
}

export function removeDraftItem(items: DraftPrescriptionItem[], key: string): DraftPrescriptionItem[] {
  return items.filter((item) => item.key !== key);
}

export function updateDraftItem(
  items: DraftPrescriptionItem[],
  key: string,
  patch: Partial<Omit<DraftPrescriptionItem, "key" | "medicine_id">>
): DraftPrescriptionItem[] {
  return items.map((item) => (item.key === key ? { ...item, ...patch } : item));
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Array order is the prescription sort_order. */
export function toPrescriptionItems(items: DraftPrescriptionItem[]): PrescriptionItemPayload[] {
  return items.map((item) => ({
    medicine_id: item.medicine_id,
    name: item.name.trim(),
    dose: blankToNull(item.dose),
    frequency: blankToNull(item.frequency),
    duration: blankToNull(item.duration),
    instructions: blankToNull(item.instructions),
  }));
}

export function draftItemErrors(items: DraftPrescriptionItem[]): Record<string, string> {
  const errors: Record<string, string> = {};
  if (items.length < 1) {
    errors.items = "prescriptions.validation.itemsRequired";
  } else if (items.length > MAX_PRESCRIPTION_ITEMS) {
    errors.items = "prescriptions.validation.itemsMax";
  }
  items.forEach((item, index) => {
    if (!item.name.trim()) {
      errors[`items.${index}.name`] = "prescriptions.validation.nameRequired";
    }
  });
  return errors;
}

export function notesPreview(notes: string | null | undefined, max = 80): string {
  const text = (notes ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}
