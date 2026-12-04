import { apiClient, QueryParams } from "@/lib/api";
import { Invoice, InvoiceItem, InvoiceListItem, PaginatedResult, PatientInvoicesSummary } from "@/types";

export interface DeletePlannedTreatmentsResult {
  deleted: string[];
  skipped: Array<{ patient_treatment_id: string; code: string }>;
  invoice: Invoice | null;
  refund_due: string | null;
}

export interface CreateInvoiceItemPayload {
  patient_treatment_id?: string | null;
  description?: string | null;
  price: number;
  quantity: number;
}

function sortInvoicesNewestFirst(items: InvoiceListItem[]): InvoiceListItem[] {
  return [...items].sort((a, b) => {
    const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
    if (timeB !== timeA) return timeB - timeA;
    return b.id.localeCompare(a.id);
  });
}

export const invoicesApi = {
  getInvoices(params?: QueryParams): Promise<PaginatedResult<InvoiceListItem>> {
    return apiClient.getPaginated<InvoiceListItem>("/invoices", params).then((result) => ({
      ...result,
      items: sortInvoicesNewestFirst(result.items),
    }));
  },

  getInvoice(id: string): Promise<Invoice> {
    return apiClient.get<Invoice>(`/invoices/${id}`);
  },

  deleteInvoice(id: string): Promise<void> {
    return apiClient.delete(`/invoices/${id}`);
  },

  deletePlannedTreatments(id: string): Promise<DeletePlannedTreatmentsResult> {
    return apiClient.post<DeletePlannedTreatmentsResult>(`/invoices/${id}/delete-planned-treatments`);
  },

  getInvoiceItems(invoiceId: string): Promise<InvoiceItem[]> {
    return apiClient.get<InvoiceItem[]>(`/invoices/${invoiceId}/items`);
  },

  addInvoiceItem(invoiceId: string, item: CreateInvoiceItemPayload): Promise<InvoiceItem> {
    return apiClient.post<InvoiceItem>(`/invoices/${invoiceId}/items`, item);
  },

  updateInvoiceItem(
    invoiceId: string,
    itemId: string,
    item: Partial<CreateInvoiceItemPayload>
  ): Promise<InvoiceItem> {
    return apiClient.put<InvoiceItem>(`/invoices/${invoiceId}/items/${itemId}`, item);
  },

  deleteInvoiceItem(invoiceId: string, itemId: string): Promise<void> {
    return apiClient.delete(`/invoices/${invoiceId}/items/${itemId}`);
  },

  getPatientSummary(patientId: string): Promise<PatientInvoicesSummary> {
    return apiClient.get<PatientInvoicesSummary>(`/patients/${patientId}/invoices-summary`);
  },
};
