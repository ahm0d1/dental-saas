import { apiClient, QueryParams } from "@/lib/api";
import { DoctorAvailability } from "@/types";

export interface DoctorAvailabilityParams {
  date_from?: string;
  date_to?: string;
}

export const doctorAvailabilityApi = {
  get(params?: DoctorAvailabilityParams): Promise<DoctorAvailability[]> {
    const query: QueryParams | undefined = params
      ? { date_from: params.date_from, date_to: params.date_to }
      : undefined;
    return apiClient.get<DoctorAvailability[]>("/doctors/availability", query);
  },
};
