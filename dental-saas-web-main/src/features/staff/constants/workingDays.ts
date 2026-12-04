import {
  BACKEND_WORKING_DAY_NAMES,
  type BackendWorkingDayName,
} from "@/lib/workingDay";

/** Lowercase day keys matching backend `App\Support\WorkingDay` / staff validation. */
export const WORKING_DAY_KEYS = BACKEND_WORKING_DAY_NAMES;

export type WorkingDayKey = BackendWorkingDayName;

export type StaffAssignableRole = "doctor" | "receptionist";

export function roleUsesWorkingDays(role: StaffAssignableRole): boolean {
  return role === "doctor";
}
