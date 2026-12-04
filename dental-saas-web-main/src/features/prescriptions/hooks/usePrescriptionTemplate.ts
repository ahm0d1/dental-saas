"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";
import { prescriptionsApi } from "../api/prescriptionsApi";

/** Letterhead signed URLs expire after 15 minutes, so refresh a little earlier. */
export const PRESCRIPTION_TEMPLATE_STALE_MS = 10 * 60 * 1000;

export function usePrescriptionTemplate() {
  return useQuery({
    queryKey: queryKeys.prescriptions.template(),
    queryFn: () => prescriptionsApi.getTemplate(),
    staleTime: PRESCRIPTION_TEMPLATE_STALE_MS,
    gcTime: Infinity,
    refetchInterval: PRESCRIPTION_TEMPLATE_STALE_MS,
    retry: 1,
  });
}
