import { apiClient, QueryParams } from "@/lib/api";
import {
  ConsentStatus,
  PaginatedResult,
  PatientTreatment,
  PatientTreatmentStatus,
  TreatmentCategory,
  TreatmentPlan,
  TreatmentPriority,
  TreatmentScope,
  TreatmentSession,
  TreatmentSessionStatus,
  TreatmentTemplate,
  TreatmentToothStatus,
} from "@/types";

export interface TreatmentTemplatePayload {
  name_ar: string;
  name_en?: string | null;
  category: TreatmentCategory;
  scope?: TreatmentScope;
  description?: string | null;
  default_price: number;
  estimated_duration_minutes: number;
  is_active?: boolean;
}

export interface CreatePatientTreatmentPayload {
  service_id?: string;
  treatment_template_id?: string;
  tooth_numbers?: string[];
  agreed_price?: number;
  appointment_id?: string;
  scope_detail?: string | null;
  diagnosis?: string | null;
  notes?: string | null;
}

export interface PatientTreatmentPayload {
  patient_id: string;
  treatment_template_id: string;
  treatment_plan_id?: string | null;
  dentist_id?: string | null;
  doctor_id?: string | null;
  tooth_numbers?: string[];
  scope_detail?: string | null;
  diagnosis?: string | null;
  clinical_status?: PatientTreatmentStatus;
  consent_status?: ConsentStatus;
  consent_document_ref?: string | null;
  priority?: TreatmentPriority;
  agreed_price?: number;
  notes?: string | null;
}

export interface UpdateTreatmentToothPayload {
  tooth_number: string;
  status?: TreatmentToothStatus;
  price?: number;
}

export interface CreateSessionPayload {
  appointment_id?: string | null;
  dentist_id?: string | null;
  session_date?: string | null;
  status?: TreatmentSessionStatus | string;
  notes?: string | null;
  tooth_numbers?: string[];
}

export interface TreatmentInvoiceSummary {
  patient_treatment_id: string;
  invoice_id?: string | null;
  total_billed: number;
  total_paid: number;
  outstanding: number;
  has_open_invoice: boolean;
  financial_status?: string;
}

export interface TreatmentTemplateListParams extends QueryParams {
  search?: string;
  category?: TreatmentCategory | string;
  scope?: TreatmentScope | string;
  active?: boolean | string;
  kind?: "clinical" | "visit";
  paginate?: boolean | string;
}

export const treatmentTemplatesApi = {
  getTemplates(params?: TreatmentTemplateListParams): Promise<PaginatedResult<TreatmentTemplate>> {
    const query: QueryParams = { ...params };
    if (params?.active !== undefined && params.active !== "") {
      query.active = params.active === true || params.active === "true" ? 1 : 0;
      delete query.is_active;
    }
    return apiClient.getPaginated<TreatmentTemplate>("/treatment-templates", query);
  },

  getTemplate(id: string): Promise<TreatmentTemplate> {
    return apiClient.get<TreatmentTemplate>(`/treatment-templates/${id}`);
  },

  createTemplate(data: TreatmentTemplatePayload): Promise<TreatmentTemplate> {
    return apiClient.post<TreatmentTemplate>("/treatment-templates", data);
  },

  updateTemplate(id: string, data: Partial<TreatmentTemplatePayload>): Promise<TreatmentTemplate> {
    return apiClient.put<TreatmentTemplate>(`/treatment-templates/${id}`, data);
  },

  toggleActive(id: string): Promise<TreatmentTemplate> {
    return apiClient.patch<TreatmentTemplate>(`/treatment-templates/${id}/toggle-active`);
  },

  setBookingDefault(id: string): Promise<TreatmentTemplate> {
    return apiClient.put<TreatmentTemplate>(`/treatment-templates/${id}/booking-default`);
  },

  clearBookingDefault(id: string): Promise<TreatmentTemplate> {
    return apiClient.delete<TreatmentTemplate>(`/treatment-templates/${id}/booking-default`);
  },

  deleteTemplate(id: string): Promise<void> {
    return apiClient.delete(`/treatment-templates/${id}`);
  },

  async listActive(params: TreatmentTemplateListParams): Promise<TreatmentTemplate[]> {
    const query: QueryParams = { ...params };
    if (params.active !== undefined) {
      query.active = params.active === true || params.active === "true" ? 1 : 0;
    }
    const data = await apiClient.get<TreatmentTemplate[] | { items: TreatmentTemplate[] }>(
      "/treatment-templates",
      query
    );
    if (Array.isArray(data)) {
      return data;
    }
    return data.items ?? [];
  },
};

export const treatmentPlansApi = {
  getPlans(patientId: string): Promise<TreatmentPlan[]> {
    return apiClient.get<TreatmentPlan[]>(`/patients/${patientId}/treatment-plans`);
  },

  createPlan(patientId: string, data: { title: string; status?: string }): Promise<TreatmentPlan> {
    return apiClient.post<TreatmentPlan>(`/patients/${patientId}/treatment-plans`, data);
  },

  updatePlan(id: string, data: { title?: string; status?: string }): Promise<TreatmentPlan> {
    return apiClient.put<TreatmentPlan>(`/treatment-plans/${id}`, data);
  },
};

export const patientTreatmentsApi = {
  getTreatments(params?: QueryParams): Promise<PaginatedResult<PatientTreatment>> {
    return apiClient.getPaginated<PatientTreatment>("/patient-treatments", params);
  },

  getPatientTreatments(patientId: string, params?: QueryParams): Promise<PaginatedResult<PatientTreatment>> {
    return apiClient.getPaginated<PatientTreatment>(`/patients/${patientId}/treatments`, params);
  },

  getNextTreatment(patientId: string): Promise<PatientTreatment | null> {
    return apiClient.get<PatientTreatment | null>(`/patients/${patientId}/next-treatment`);
  },

  createTreatment(data: PatientTreatmentPayload): Promise<PatientTreatment> {
    return apiClient.post<PatientTreatment>("/patient-treatments", data);
  },

  createPatientTreatment(patientId: string, data: CreatePatientTreatmentPayload): Promise<PatientTreatment> {
    return apiClient.post<PatientTreatment>(`/patients/${patientId}/treatments`, data);
  },

  updateTreatment(id: string, data: Partial<PatientTreatmentPayload>): Promise<PatientTreatment> {
    return apiClient.put<PatientTreatment>(`/patient-treatments/${id}`, data);
  },

  updateTeeth(treatmentId: string, teeth: UpdateTreatmentToothPayload[]): Promise<PatientTreatment> {
    return apiClient.patch<PatientTreatment>(`/patient-treatments/${treatmentId}/teeth`, { teeth });
  },

  updateClinicalStatus(
    id: string,
    data: { clinical_status: PatientTreatmentStatus; cancellation_reason?: string }
  ): Promise<PatientTreatment> {
    return apiClient.patch<PatientTreatment>(`/patient-treatments/${id}/status`, data);
  },

  retreat(id: string, data?: Partial<PatientTreatmentPayload> & { agreed_price?: number }): Promise<PatientTreatment> {
    return apiClient.post<PatientTreatment>(`/patient-treatments/${id}/retreat`, data ?? {});
  },

  deleteTreatment(id: string): Promise<void> {
    return apiClient.delete(`/patient-treatments/${id}`);
  },

  createSession(treatmentId: string, payload: CreateSessionPayload): Promise<TreatmentSession> {
    return apiClient
      .post<{ session: TreatmentSession }>(`/patient-treatments/${treatmentId}/sessions`, payload)
      .then((data) => data.session);
  },

  updateSession(sessionId: string, payload: Partial<CreateSessionPayload>): Promise<TreatmentSession> {
    return apiClient
      .patch<{ session: TreatmentSession }>(`/treatment-sessions/${sessionId}`, payload)
      .then((data) => data.session);
  },

  getInvoiceSummary(treatmentId: string): Promise<TreatmentInvoiceSummary> {
    return apiClient.get<TreatmentInvoiceSummary>(`/patient-treatments/${treatmentId}/invoice-summary`);
  },
};
