import { apiClient, QueryParams } from "@/lib/api";
import { PaginatedResult, Patient } from "@/types";

export interface CreatePatientPayload {
  full_name: string;
  phone: string;
  date_of_birth?: string | null;
  gender?: "male" | "female" | null;
  address?: string | null;
  medical_history?: Record<string, unknown> | null;
  notes?: string | null;
  whatsapp_opt_out?: boolean;
}

export interface UpdatePatientPayload extends Partial<CreatePatientPayload> {}

export const patientsApi = {
  getPatients(params?: QueryParams): Promise<PaginatedResult<Patient>> {
    return apiClient.getPaginated<Patient>("/patients", params);
  },

  /** Addresses already used in the clinic, most used first. */
  getAddressSuggestions(): Promise<string[]> {
    return apiClient.get<string[]>("/patients/address-suggestions");
  },

  getPatient(id: string): Promise<Patient> {
    return apiClient.get<Patient>(`/patients/${id}`);
  },

  createPatient(data: CreatePatientPayload): Promise<Patient> {
    return apiClient.post<Patient>("/patients", data);
  },

  updatePatient(id: string, data: UpdatePatientPayload): Promise<Patient> {
    return apiClient.put<Patient>(`/patients/${id}`, data);
  },

  deletePatient(id: string): Promise<void> {
    return apiClient.delete(`/patients/${id}`);
  },

  downloadImportTemplate(): Promise<{ blob: Blob; filename: string }> {
    return apiClient.download("/patients/import/template");
  },

  previewImport(file: File): Promise<PatientImportPreview> {
    const body = new FormData();
    body.append("file", file);
    return apiClient.post<PatientImportPreview>("/patients/import/preview", body);
  },

  reinterpretImport(jobId: string, dateOrder: "DMY" | "MDY"): Promise<PatientImportPreview> {
    return apiClient.post<PatientImportPreview>(`/patients/import/${jobId}/preview`, {
      date_order: dateOrder,
    });
  },

  confirmImport(jobId: string, idempotencyKey: string): Promise<PatientImportResult> {
    return apiClient.post<PatientImportResult>(
      `/patients/import/${jobId}/confirm`,
      {},
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
  },

  cancelImport(jobId: string): Promise<{ cancelled: boolean }> {
    return apiClient.delete(`/patients/import/${jobId}`);
  },

  downloadImportErrors(jobId: string): Promise<{ blob: Blob; filename: string }> {
    return apiClient.download(`/patients/import/${jobId}/errors`);
  },
};

export interface PatientImportPreview {
  job_id: string;
  file?: string;
  sheet: string;
  sheet_message: string;
  date_order: "DMY" | "MDY";
  date_order_assumed: boolean;
  counts: {
    valid: number;
    errors: number;
    duplicates: number;
    blank: number;
    total_rows: number;
  };
  warnings: string[];
  groups: { code: string; count: number; label: string }[];
  preview: PatientImportPreviewRow[];
  errors: { row: number; column: string; value: string; message: string; fix: string }[];
  error_total: number;
  age_without_dob: number;
}

export interface PatientImportPreviewRow {
  row: number;
  status: "valid" | "error" | "duplicate";
  name: string;
  phone: string;
  address: string;
  age: string;
  gender: string;
  issues: { column: string; message: string; fix: string; warning: boolean }[];
}

export interface PatientImportResult {
  created: number;
  skipped_duplicates: number;
  failed: number;
  sheet: string;
  age_without_dob: number;
  age_notice: string | null;
  error_report: boolean;
}
