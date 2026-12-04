import { apiClient, QueryParams } from "@/lib/api";
import { PaginationMeta, PaymentMethod, Refund, RefundListSummary, RefundReasonCode, RefundType } from "@/types";

export interface CreateRefundPayload {
  type: RefundType;
  amount?: number;
  reason_code: RefundReasonCode;
  reason_note?: string | null;
  refunded_payment_id?: string | null;
  method?: PaymentMethod;
}

export interface RefundListResult {
  items: Refund[];
  meta: PaginationMeta;
  summary: RefundListSummary;
}

export const refundsApi = {
  async getRefunds(params?: QueryParams): Promise<RefundListResult> {
    const data = await apiClient.get<{
      items: Refund[];
      meta: PaginationMeta;
      summary: RefundListSummary;
    }>("/refunds", params);

    return {
      items: data.items ?? [],
      meta: data.meta,
      summary: data.summary ?? { total_amount: 0, total_count: 0, performers: [] },
    };
  },

  createRefund(invoiceId: string, payload: CreateRefundPayload, idempotencyKey?: string): Promise<Refund> {
    return apiClient.post<Refund>(
      `/invoices/${invoiceId}/refunds`,
      payload,
      idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined,
    );
  },
};
