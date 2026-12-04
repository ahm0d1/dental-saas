import { apiClient } from "@/lib/api";
import {
  CashMovement,
  CloseTreasuryDayPayload,
  CountTreasuryDayPayload,
  CreateCashMovementPayload,
  HandoverCountPayload,
  TreasuryDayReport,
  TreasuryHandover,
  TreasuryHistoryReport,
  TreasuryStatus,
} from "../types";

export const treasuryApi = {
  status() {
    return apiClient.get<TreasuryStatus>("/treasury/status");
  },

  day(date: string) {
    return apiClient.get<TreasuryDayReport>(`/treasury/days/${date}`);
  },

  history(from: string, to: string) {
    return apiClient.get<TreasuryHistoryReport>("/treasury/days", { from, to });
  },

  reopen(date: string) {
    return apiClient.delete<TreasuryDayReport>(`/treasury/days/${date}/close`);
  },

  movements(date: string) {
    return apiClient.get<CashMovement[]>("/treasury/cash-movements", { date });
  },

  createMovement(payload: CreateCashMovementPayload, idempotencyKey?: string) {
    return apiClient.post<CashMovement>(
      "/treasury/cash-movements",
      payload,
      idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined,
    );
  },

  deleteMovement(id: string) {
    return apiClient.delete<null>(`/treasury/cash-movements/${id}`);
  },

  closeDay(date: string, payload: CloseTreasuryDayPayload) {
    return apiClient.post<TreasuryDayReport>(`/treasury/days/${date}/close`, payload);
  },

  countDay(date: string, payload: CountTreasuryDayPayload) {
    return apiClient.post<TreasuryDayReport>(`/treasury/days/${date}/count`, payload);
  },

  reviewTreasuryDay(date: string, note?: string) {
    return apiClient.post<TreasuryDayReport>(`/treasury/days/${date}/review`, note ? { note } : {});
  },

  reviewHandover(id: string, note?: string) {
    return apiClient.post<TreasuryHandover>(`/treasury/handovers/${id}/review`, note ? { note } : {});
  },

  handOver(payload: HandoverCountPayload) {
    return apiClient.post<TreasuryHandover>("/treasury/handovers", payload);
  },

  receiveHandover(id: string, payload: HandoverCountPayload) {
    return apiClient.post<TreasuryHandover>(`/treasury/handovers/${id}/receive`, payload);
  },
};
