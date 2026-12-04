import { apiClient } from "@/lib/api";
import type { ClinicWorkingHoursResponse, ClinicWorkingHoursSchedule } from "../types";

export const clinicHoursApi = {
  getWorkingHours(): Promise<ClinicWorkingHoursResponse> {
    return apiClient.get<ClinicWorkingHoursResponse>("/clinic/working-hours");
  },

  updateWorkingHours(
    schedule: ClinicWorkingHoursSchedule
  ): Promise<ClinicWorkingHoursResponse> {
    return apiClient.put<ClinicWorkingHoursResponse>("/clinic/working-hours", schedule);
  },
};
