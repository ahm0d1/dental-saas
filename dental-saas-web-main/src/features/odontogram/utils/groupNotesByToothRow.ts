import type { ToothNote } from "@/types";

export function groupNotesByToothRow(notes: ToothNote[]): Map<string, ToothNote[]> {
  const grouped = new Map<string, ToothNote[]>();
  for (const note of notes) {
    const current = grouped.get(note.patient_treatment_tooth_id);
    if (current) current.push(note);
    else grouped.set(note.patient_treatment_tooth_id, [note]);
  }
  return grouped;
}
