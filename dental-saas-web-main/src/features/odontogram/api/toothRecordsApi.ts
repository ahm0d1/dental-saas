import { apiClient } from "@/lib/api";
import type { OdontogramToothData } from "@/types";

export interface OdontogramPayload {
  records: [];
  treatment_status_by_tooth: Record<string, string>;
  teeth: Record<string, OdontogramToothData>;
}

export const toothRecordsApi = {
  async getOdontogram(patientId: string): Promise<OdontogramPayload> {
    const data = await apiClient.get<OdontogramPayload>(`/patients/${patientId}/odontogram`);
    return {
      records: [],
      treatment_status_by_tooth: data.treatment_status_by_tooth || {},
      teeth: data.teeth || {},
    };
  },
};
