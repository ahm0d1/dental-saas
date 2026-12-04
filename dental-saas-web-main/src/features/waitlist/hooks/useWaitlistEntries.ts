"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";
import { waitlistApi } from "../api/waitlistApi";
import { WaitlistFilters } from "../types";

export function useWaitlistEntries(filters: WaitlistFilters, enabled = true) {
  return useQuery({
    queryKey: queryKeys.waitlist.list({
      status: filters.status,
      doctor_id: filters.doctor_id,
      date: filters.date,
      search: filters.search,
      sort: filters.sort,
      page: filters.page,
      per_page: filters.per_page,
    }),
    queryFn: () =>
      waitlistApi.list({
        status: filters.status,
        doctor_id: filters.doctor_id || undefined,
        date: filters.date || undefined,
        search: filters.search.trim() || undefined,
        sort: filters.sort === "date_from" ? "date_from" : undefined,
        page: filters.page,
        per_page: filters.per_page,
      }),
    enabled,
  });
}
