import { apiClient } from "@/lib/api";

export interface XrayAttachment {
  id: string;
  patient_id: string;
  appointment_id: string | null;
  file_type: string;
  temporary_url: string;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export const xrayAttachmentsApi = {
  list(patientId: string): Promise<XrayAttachment[]> {
    return apiClient
      .get<{ items: XrayAttachment[] }>(`/patients/${patientId}/xray-attachments`)
      .then((data) => data.items ?? []);
  },

  upload(patientId: string, file: File, appointmentId?: string | null): Promise<XrayAttachment> {
    const formData = new FormData();
    formData.append("file", file);
    if (appointmentId) {
      formData.append("appointment_id", appointmentId);
    }
    return apiClient.post<XrayAttachment>(`/patients/${patientId}/xray-attachments`, formData);
  },

  delete(patientId: string, xrayId: string): Promise<void> {
    return apiClient.delete(`/patients/${patientId}/xray-attachments/${xrayId}`);
  },
};
