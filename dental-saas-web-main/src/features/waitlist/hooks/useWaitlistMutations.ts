"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";
import { waitlistApi } from "../api/waitlistApi";
import { CreateWaitlistEntryPayload, UpdateWaitlistEntryPayload } from "../types";

function useInvalidateWaitlist() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.waitlist.lists() });
}

export function useCreateWaitlistEntry() {
  const invalidate = useInvalidateWaitlist();
  return useMutation({
    mutationFn: (payload: CreateWaitlistEntryPayload) => waitlistApi.create(payload),
    onSuccess: invalidate,
  });
}

export function useUpdateWaitlistEntry() {
  const invalidate = useInvalidateWaitlist();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWaitlistEntryPayload }) =>
      waitlistApi.update(id, payload),
    onSuccess: invalidate,
  });
}

export function useRemoveWaitlistEntry() {
  const invalidate = useInvalidateWaitlist();
  return useMutation({
    mutationFn: (id: string) => waitlistApi.remove(id),
    onSuccess: invalidate,
  });
}
