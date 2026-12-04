import { apiClient } from "@/lib/api";
import { LabWorkType } from "@/types";

export const labWorkTypesApi = {
  getLabWorkTypes(): Promise<LabWorkType[]> {
    return apiClient.get<LabWorkType[]>("/lab-work-types");
  },

  createLabWorkType(name: string): Promise<LabWorkType> {
    return apiClient.post<LabWorkType>("/lab-work-types", { name });
  },

  deleteLabWorkType(id: string): Promise<unknown> {
    return apiClient.delete(`/lab-work-types/${id}`);
  },
};
