import { apiClient, QueryParams } from "@/lib/api";
import { Lab, PaginatedResult } from "@/types";

export interface LabPayload {
  name: string;
  phone: string;
  contact_person?: string | null;
  address?: string | null;
  default_turnaround_days?: number | null;
  notes?: string | null;
}

export interface LabListParams extends QueryParams {
  status?: "active" | "inactive" | "all";
}

export const labsApi = {
  getLabs(params?: LabListParams): Promise<PaginatedResult<Lab>> {
    return apiClient.getPaginated<Lab>("/labs", params);
  },

  createLab(data: LabPayload): Promise<Lab> {
    return apiClient.post<Lab>("/labs", data);
  },

  updateLab(id: string, data: LabPayload): Promise<Lab> {
    return apiClient.put<Lab>(`/labs/${id}`, data);
  },

  deactivateLab(id: string): Promise<Lab> {
    return apiClient.patch<Lab>(`/labs/${id}/deactivate`, {});
  },

  reactivateLab(id: string): Promise<Lab> {
    return apiClient.patch<Lab>(`/labs/${id}/reactivate`, {});
  },

  deleteLab(id: string): Promise<unknown> {
    return apiClient.delete(`/labs/${id}`);
  },
};
