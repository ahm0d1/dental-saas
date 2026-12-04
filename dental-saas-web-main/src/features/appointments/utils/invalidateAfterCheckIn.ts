import { QueryClient } from "@tanstack/react-query";
import { invalidateWaitingPatientsQueries } from "@/features/dashboard/utils/waitingPatientsQuery";
import { apiCache, apiEvents } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";

export async function invalidateAfterCheckIn(
  queryClient: QueryClient,
  options?: { doctorIds?: string[] },
): Promise<void> {
  const doctorIds = options?.doctorIds?.filter(Boolean) ?? [];

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.doctorAvailability.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.unresolvedVisits.all }),
    doctorIds.length > 0
      ? Promise.all(doctorIds.map((id) => invalidateWaitingPatientsQueries(queryClient, id)))
      : queryClient.invalidateQueries({ queryKey: queryKeys.waitingPatients.all }),
  ]);
  apiCache.invalidate("picker:doctors");
  apiEvents.triggerAppointmentsRefresh();
}
