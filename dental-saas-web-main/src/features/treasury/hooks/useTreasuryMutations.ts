"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { treasuryApi } from "../api/treasuryApi";
import { CloseTreasuryDayPayload, CountTreasuryDayPayload, CreateCashMovementPayload, HandoverCountPayload } from "../types";

function useInvalidateTreasury() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.treasury.all });
}

export function useCreateCashMovement() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({
      payload,
      idempotencyKey,
    }: {
      payload: CreateCashMovementPayload;
      idempotencyKey?: string;
    }) => treasuryApi.createMovement(payload, idempotencyKey),
    onSuccess: invalidate,
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        invalidate();
      }
    },
  });
}

export function useDeleteCashMovement() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: (id: string) => treasuryApi.deleteMovement(id),
    onSuccess: invalidate,
  });
}

export function useCloseTreasuryDay() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ date, payload }: { date: string; payload: CloseTreasuryDayPayload }) =>
      treasuryApi.closeDay(date, payload),
    onSuccess: invalidate,
  });
}

export function useCountTreasuryDay() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ date, payload }: { date: string; payload: CountTreasuryDayPayload }) =>
      treasuryApi.countDay(date, payload),
    onSuccess: invalidate,
  });
}

export function useReviewTreasuryDay() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ date, note }: { date: string; note?: string }) => treasuryApi.reviewTreasuryDay(date, note),
    onSuccess: invalidate,
  });
}

export function useReviewHandover() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => treasuryApi.reviewHandover(id, note),
    onSuccess: invalidate,
  });
}

export function useHandOverDrawer() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: (payload: HandoverCountPayload) => treasuryApi.handOver(payload),
    onSuccess: invalidate,
  });
}

export function useReceiveHandover() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: HandoverCountPayload }) =>
      treasuryApi.receiveHandover(id, payload),
    onSuccess: invalidate,
  });
}

export function useReopenTreasuryDay() {
  const invalidate = useInvalidateTreasury();
  return useMutation({
    mutationFn: (date: string) => treasuryApi.reopen(date),
    onSuccess: invalidate,
  });
}
