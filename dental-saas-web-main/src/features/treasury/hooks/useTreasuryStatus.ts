"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";
import { treasuryApi } from "../api/treasuryApi";
import { TREASURY_LIVE_REFRESH } from "./liveRefresh";

export function useTreasuryStatus(enabled = true) {
  return useQuery({
    queryKey: queryKeys.treasury.status(),
    queryFn: () => treasuryApi.status(),
    enabled,
    ...TREASURY_LIVE_REFRESH,
  });
}
