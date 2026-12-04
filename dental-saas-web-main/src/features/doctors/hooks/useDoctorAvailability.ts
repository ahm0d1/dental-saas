"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { doctorAvailabilityApi } from "@/features/doctors/api/doctorAvailabilityApi";
import { todayAvailabilityRangeIso } from "@/features/doctors/utils/todayAvailabilityRange";
import { queryKeys } from "@/lib/query/queryKeys";

export interface UseDoctorAvailabilityOptions {
  enabled?: boolean;
  dateFrom?: string;
  dateTo?: string;
}

export function useDoctorAvailability(options: UseDoctorAvailabilityOptions = {}) {
  const { enabled = true, dateFrom, dateTo } = options;

  const range = useMemo(() => {
    if (dateFrom && dateTo) {
      return { date_from: dateFrom, date_to: dateTo };
    }
    return todayAvailabilityRangeIso();
  }, [dateFrom, dateTo]);

  return useQuery({
    queryKey: queryKeys.doctorAvailability.window(range.date_from, range.date_to),
    queryFn: () => doctorAvailabilityApi.get(range),
    enabled,
    staleTime: 30_000,
  });
}
