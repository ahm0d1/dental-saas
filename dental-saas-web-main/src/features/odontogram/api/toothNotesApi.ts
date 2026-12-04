import { apiClient } from "@/lib/api";
import type { ToothNote } from "@/types";

export const toothNotesApi = {
  list(patientId: string): Promise<ToothNote[]> {
    return apiClient.get<ToothNote[]>(`/patients/${patientId}/tooth-notes`);
  },

  create(patientId: string, data: { patient_treatment_tooth_id: string; body: string }): Promise<ToothNote> {
    return apiClient.post<ToothNote>(`/patients/${patientId}/tooth-notes`, data);
  },

  delete(noteId: string): Promise<unknown> {
    return apiClient.delete(`/tooth-notes/${noteId}`);
  },
};
