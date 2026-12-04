import { BACKEND_WORKING_DAY_NAMES } from "@/lib/workingDay";
import type { ClinicWorkingHoursSchedule } from "./types";

export const DEFAULT_CLINIC_OPEN = "09:00";
export const DEFAULT_CLINIC_CLOSE = "21:00";

export function createDefaultClinicWorkingHours(): ClinicWorkingHoursSchedule {
  const schedule = {} as ClinicWorkingHoursSchedule;
  for (const day of BACKEND_WORKING_DAY_NAMES) {
    schedule[day] = {
      is_open: true,
      open: DEFAULT_CLINIC_OPEN,
      close: DEFAULT_CLINIC_CLOSE,
    };
  }
  return schedule;
}
