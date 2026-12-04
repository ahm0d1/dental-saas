"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";
import { treasuryApi } from "../api/treasuryApi";

export function useTreasuryHistory(from: string | null, to: string | null, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.treasury.history(from ?? "", to ?? ""),
    queryFn: () => treasuryApi.history(from as string, to as string),
    enabled: enabled && Boolean(from && to),
  });
}
