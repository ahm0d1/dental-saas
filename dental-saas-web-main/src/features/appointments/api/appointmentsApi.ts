import { apiClient, QueryParams } from "@/lib/api";
import { Appointment, AppointmentStatus, PaginatedResult } from "@/types";
import type { WaitlistEntry } from "@/features/waitlist/types";

export interface CreateAppointmentPayload {
    patient_id: string;
    doctor_id: string;
    scheduled_at: string;
    duration_minutes: number;
    appointment_type?: "consultation" | "treatment_visit" | "follow_up" | "emergency";
    service_id?: string | null;
    fee?: number | null;
    notes?: string | null;
    patient_treatment_ids?: string[];
}

export interface UpdateAppointmentPayload extends Partial<CreateAppointmentPayload> { }

export interface UpdateAppointmentStatusPayload {
    status: AppointmentStatus;
    doctor_id?: string | null;
}

export interface UnresolvedAppointment {
    id: string;
    patient_name: string;
    doctor_name: string;
    scheduled_at: string;
    status: AppointmentStatus;
}

export const appointmentsApi = {
    getAppointments(params?: QueryParams): Promise<PaginatedResult<Appointment>> {
        return apiClient.getPaginated<Appointment>("/appointments", params);
    },

    getUnresolvedAppointments(params?: QueryParams): Promise<PaginatedResult<UnresolvedAppointment>> {
        return apiClient.getPaginated<UnresolvedAppointment>("/appointments/unresolved", params);
    },

    getAppointment(id: string): Promise<Appointment> {
        return apiClient.get<Appointment>(`/appointments/${id}`);
    },

    sameDayNotice(patientId: string, on: string, except?: string): Promise<string[]> {
        return apiClient
            .get<{ times: string[] }>("/appointments/same-day-notice", {
                patient_id: patientId,
                on,
                except,
            })
            .then((data) => data.times ?? []);
    },

    resendWhatsapp(
        appointmentId: string,
        messageId: string
    ): Promise<{ id: string; type: string; status: string; skip_reason: string | null }> {
        return apiClient.post(`/appointments/${appointmentId}/whatsapp/${messageId}/resend`, {});
    },

    createAppointment(data: CreateAppointmentPayload): Promise<Appointment> {
        return apiClient.post<Appointment>("/appointments", data);
    },

    updateAppointment(id: string, data: UpdateAppointmentPayload): Promise<Appointment> {
        return apiClient.put<Appointment>(`/appointments/${id}`, data);
    },

    /** A cancellation also returns the waitlist entry it put back to waiting, if any. */
    updateAppointmentStatus(
        id: string,
        data: UpdateAppointmentStatusPayload
    ): Promise<Appointment & { requeued_waitlist_entry?: WaitlistEntry | null }> {
        return apiClient.patch(`/appointments/${id}/status`, data);
    },

    /** Returns the waitlist entry the deletion put back to waiting, if any. */
    deleteAppointment(id: string): Promise<{ requeued_waitlist_entry: WaitlistEntry | null } | null> {
        return apiClient.delete(`/appointments/${id}`);
    },
};

export { doctorsApi } from "@/features/doctors/api/doctorsApi";
