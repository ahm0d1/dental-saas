import { apiClient } from "@/lib/api";
import { Payment, PaymentMethod } from "@/types";

export interface CreatePaymentPayload {
  amount: number;
  deduct_amount?: number;
  deduct_reason?: string | null;
  method: PaymentMethod;
  notes?: string | null;
}

export const paymentsApi = {
  getPayments(invoiceId: string): Promise<Payment[]> {
    return apiClient.get<Payment[]>(`/invoices/${invoiceId}/payments`);
  },

  createPayment(invoiceId: string, data: CreatePaymentPayload, idempotencyKey?: string): Promise<Payment> {
    return apiClient.post<Payment>(
      `/invoices/${invoiceId}/payments`,
      data,
      idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined,
    );
  },
};
