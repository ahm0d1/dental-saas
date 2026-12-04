import { apiClient, QueryParams } from "@/lib/api";
import { Medicine, PaginatedResult } from "@/types";

export interface MedicinePayload {
  name: string;
  default_dose?: string | null;
  default_frequency?: string | null;
  default_duration?: string | null;
  default_instructions?: string | null;
}

export interface MedicineListParams extends QueryParams {
  search?: string;
  is_active?: boolean;
}

export interface CreateMedicineResult {
  medicine: Medicine;
  status: number;
}

export const medicinesApi = {
  getMedicines(params?: MedicineListParams): Promise<PaginatedResult<Medicine>> {
    const query: QueryParams | undefined = params ? { ...params } : undefined;
    if (query && params && params.is_active !== undefined) {
      // Laravel's boolean rule accepts 1/0, not the strings "true"/"false".
      query.is_active = params.is_active ? 1 : 0;
    }
    return apiClient.getPaginated<Medicine>("/medicines", query);
  },

  createMedicine(data: MedicinePayload): Promise<CreateMedicineResult> {
    return apiClient.postWithStatus<Medicine>("/medicines", data).then((result) => ({
      medicine: result.data,
      status: result.status,
    }));
  },

  updateMedicine(id: string, data: MedicinePayload): Promise<Medicine> {
    return apiClient.put<Medicine>(`/medicines/${id}`, data);
  },

  deactivateMedicine(id: string): Promise<Medicine> {
    return apiClient.patch<Medicine>(`/medicines/${id}/deactivate`, {});
  },

  restoreMedicine(id: string): Promise<Medicine> {
    return apiClient.patch<Medicine>(`/medicines/${id}/restore`, {});
  },
};
