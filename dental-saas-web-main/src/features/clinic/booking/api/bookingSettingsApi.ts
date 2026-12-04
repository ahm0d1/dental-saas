import { apiClient } from "@/lib/api";
import type { ClinicBookingSettings, ClinicBookingSettingsUpdate } from "../types";

export const bookingSettingsApi = {
  get(): Promise<ClinicBookingSettings> {
    return apiClient.get<ClinicBookingSettings>("/clinic/booking-settings");
  },

  update(payload: ClinicBookingSettingsUpdate): Promise<ClinicBookingSettings> {
    return apiClient.put<ClinicBookingSettings>("/clinic/booking-settings", payload);
  },
};
