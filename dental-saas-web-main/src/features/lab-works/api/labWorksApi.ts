import { apiClient, QueryParams } from "@/lib/api";
import { LabWork, LabWorkStatus, LabWorkSummary, PaginatedResult } from "@/types";

export interface LabWorkListParams extends QueryParams {
  tab?: "at_lab" | "received" | "all";
  timing?: "overdue" | "due_today" | "due_this_week" | "";
  lab_id?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
  patient_id?: string;
}

export interface LabWorkPayload {
  patient_id: string;
  lab_id: string;
  description: string;
  notes?: string | null;
  sent_on: string;
  expected_on?: string | null;
}

export interface UpdateLabWorkPayload {
  lab_id?: string;
  description?: string;
  notes?: string | null;
  sent_on?: string;
  expected_on?: string;
  received_on?: string | null;
}

export const labWorksApi = {
  getLabWorks(params?: LabWorkListParams): Promise<PaginatedResult<LabWork>> {
    return apiClient.getPaginated<LabWork>("/lab-works", params);
  },

  getPatientLabWorks(patientId: string, params?: LabWorkListParams): Promise<PaginatedResult<LabWork>> {
    return apiClient.getPaginated<LabWork>(`/patients/${patientId}/lab-works`, params);
  },

  getSummary(): Promise<LabWorkSummary> {
    return apiClient.get<LabWorkSummary>("/lab-works/summary");
  },

  createLabWork(data: LabWorkPayload): Promise<LabWork> {
    return apiClient.post<LabWork>("/lab-works", data);
  },

  updateLabWork(id: string, data: UpdateLabWorkPayload): Promise<LabWork> {
    return apiClient.put<LabWork>(`/lab-works/${id}`, data);
  },

  updateStatus(id: string, status: LabWorkStatus, receivedOn?: string | null): Promise<LabWork> {
    return apiClient.patch<LabWork>(`/lab-works/${id}/status`, {
      status,
      ...(receivedOn ? { received_on: receivedOn } : {}),
    });
  },
};
