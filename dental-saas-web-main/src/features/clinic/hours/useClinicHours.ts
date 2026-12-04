"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { queryKeys } from "@/lib/query/queryKeys";
import { createDefaultClinicWorkingHours } from "./defaults";
import {
  boundsForDateString,
  computeVisibleHourRange,
  getDayHoursForDate,
  getDayHoursForDateString,
  isClosedDay,
  isHourRowBookable,
} from "./clinicHoursUtils";
import { clinicHoursApi } from "./api/clinicHoursApi";
import type { ClinicWorkingHoursSchedule } from "./types";

export function useClinicHours(options?: { enabled?: boolean }) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.clinicHours.all,
    queryFn: () => clinicHoursApi.getWorkingHours(),
    staleTime: 5 * 60_000,
    enabled: options?.enabled !== false,
  });

  const schedule = useMemo(
    () => query.data?.working_hours ?? createDefaultClinicWorkingHours(),
    [query.data?.working_hours]
  );

  const timezone = query.data?.timezone ?? "Africa/Cairo";

  const invalidate = useCallback(() => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.clinicHours.all });
  }, [queryClient]);

  return {
    ...query,
    schedule,
    timezone,
    invalidate,
    getDayHoursForDate: (date: Date) => getDayHoursForDate(schedule, date),
    getDayHoursForDateString: (date: string) => getDayHoursForDateString(schedule, date),
    isClosedDay: (date: Date) => isClosedDay(schedule, date),
    boundsForDateString: (date: string) => boundsForDateString(schedule, date),
    isHourRowBookable: (date: Date, hour: number) => isHourRowBookable(schedule, date, hour),
    computeVisibleHourRange: (
      dates: Date[],
      appointments: { scheduled_at: string; duration_minutes?: number }[] = []
    ) => computeVisibleHourRange(schedule, dates, appointments),
  };
}

export type { ClinicWorkingHoursSchedule };
