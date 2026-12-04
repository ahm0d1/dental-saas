import type { BackendWorkingDayName } from "@/lib/workingDay";

export type ClinicDayHours = {
  is_open: boolean;
  open: string;
  close: string;
};

export type ClinicWorkingHoursSchedule = Record<BackendWorkingDayName, ClinicDayHours>;

export type ClinicWorkingHoursResponse = {
  working_hours: ClinicWorkingHoursSchedule;
  timezone: string;
};
