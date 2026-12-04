import { apiClient } from "@/lib/api";
import { BackendWorkingDayName } from "@/lib/workingDay";
import { Doctor } from "@/types";

export const doctorsApi = {
  getDoctors(options?: { day?: BackendWorkingDayName }): Promise<Doctor[]> {
    if (options?.day) {
      return apiClient.get<Doctor[]>("/doctors", { day: options.day });
    }
    return apiClient.get<Doctor[]>("/doctors");
  },
};
