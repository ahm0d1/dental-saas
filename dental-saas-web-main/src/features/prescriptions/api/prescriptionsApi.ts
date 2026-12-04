import { apiClient, QueryParams } from "@/lib/api";
import { PaginatedResult, Prescription } from "@/types";
import type { PrescriptionContentLayout } from "../utils/prescriptionSheetLayout";

export interface PrescriptionItemPayload {
  medicine_id: string | null;
  name: string;
  dose: string | null;
  frequency: string | null;
  duration: string | null;
  instructions: string | null;
}

export interface PrescriptionPayload {
  notes: string | null;
  items: PrescriptionItemPayload[];
  appointment_id?: string;
}

export interface PrescriptionListParams extends QueryParams {
  page?: number;
  per_page?: number;
}

export interface PrescriptionTemplate {
  temporary_url: string | null;
  layout: PrescriptionContentLayout | null;
}

export const prescriptionsApi = {
  getPatientPrescriptions(
    patientId: string,
    params?: PrescriptionListParams
  ): Promise<PaginatedResult<Prescription>> {
    return apiClient.getPaginated<Prescription>(`/patients/${patientId}/prescriptions`, params);
  },

  getPrescription(id: string): Promise<Prescription> {
    return apiClient.get<Prescription>(`/prescriptions/${id}`);
  },

  createPrescription(patientId: string, data: PrescriptionPayload): Promise<Prescription> {
    return apiClient.post<Prescription>(`/patients/${patientId}/prescriptions`, data);
  },

  updatePrescription(id: string, data: PrescriptionPayload): Promise<Prescription> {
    return apiClient.put<Prescription>(`/prescriptions/${id}`, data);
  },

  deletePrescription(id: string): Promise<unknown> {
    return apiClient.delete(`/prescriptions/${id}`);
  },

  getTemplate(): Promise<PrescriptionTemplate> {
    return apiClient.get<PrescriptionTemplate>("/clinic/prescription-template");
  },

  uploadImage(id: string, image: Blob): Promise<Prescription> {
    const body = new FormData();
    const png = image.type === "image/png" ? image : new Blob([image], { type: "image/png" });
    body.append("image", png, "prescription.png");
    return apiClient.post<Prescription>(`/prescriptions/${id}/image`, body);
  },
};
