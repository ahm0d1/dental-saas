"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";
import { treasuryApi } from "../api/treasuryApi";
import { TREASURY_LIVE_REFRESH } from "./liveRefresh";

export function useTreasuryDay(date: string | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.treasury.day(date ?? ""),
    queryFn: () => treasuryApi.day(date as string),
    enabled: enabled && Boolean(date),
    ...TREASURY_LIVE_REFRESH,
  });
}
