import { QueryClient } from "@tanstack/react-query";
import { appointmentsApi } from "@/features/appointments/api/appointmentsApi";
import { QueryParams } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";

export function todayWaitingWindowIso(): {
  checked_in_from: string;
  checked_in_to: string;
} {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  return {
    checked_in_from: start.toISOString(),
    checked_in_to: end.toISOString(),
  };
}

export function buildWaitingPatientsQueryFilters(doctorId: string): {
  checkedInFilters: QueryParams;
  inVisitFilters: QueryParams;
} {
  const { checked_in_from, checked_in_to } = todayWaitingWindowIso();

  return {
    checkedInFilters: {
      doctor_id: doctorId,
      status: "checked_in",
      sort: "checked_in_at",
      checked_in_from,
      checked_in_to,
      per_page: 100,
    },
    inVisitFilters: {
      doctor_id: doctorId,
      status: "in_progress",
      started_from: checked_in_from,
      started_to: checked_in_to,
      per_page: 100,
    },
  };
}

export function waitingPatientsQueryKeysForDoctor(doctorId: string): {
  checkedIn: readonly unknown[];
  inVisit: readonly unknown[];
} {
  const { checkedInFilters, inVisitFilters } = buildWaitingPatientsQueryFilters(doctorId);

  return {
    checkedIn: queryKeys.waitingPatients.checkedInList(doctorId, checkedInFilters),
    inVisit: queryKeys.waitingPatients.inVisitList(doctorId, inVisitFilters),
  };
}

export async function invalidateWaitingPatientsQueries(
  queryClient: QueryClient,
  doctorId: string,
): Promise<void> {
  const keys = waitingPatientsQueryKeysForDoctor(doctorId);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.checkedIn }),
    queryClient.invalidateQueries({ queryKey: keys.inVisit }),
  ]);
}

export async function fetchWaitingPatientsCheckedIn(doctorId: string) {
  const { checkedInFilters } = buildWaitingPatientsQueryFilters(doctorId);
  return appointmentsApi.getAppointments(checkedInFilters);
}

export async function fetchWaitingPatientsInVisit(doctorId: string) {
  const { inVisitFilters } = buildWaitingPatientsQueryFilters(doctorId);
  return appointmentsApi.getAppointments(inVisitFilters);
}
