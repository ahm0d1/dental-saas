import { ApiError, apiClient } from "@/lib/api";

export interface BookingCandidate {
  id: string;
  name: string;
}

export interface PendingBooking {
  id: string;
  patient_id: string;
  doctor_id: string;
  scheduled_at: string;
  status: string;
  submitted_name?: string | null;
  submitted_address?: string | null;
  submitted_date_of_birth?: string | null;
  pending_expires_at?: string | null;
  phone_requests_today?: number;
  patient?: { id: string; name: string } | null;
  doctor?: { id: string; name: string } | null;
}

export interface RescheduleRequestRow {
  id: string;
  appointment_id: string;
  patient_name: string | null;
  current_start: string | null;
  proposed_start: string;
  expires_at: string;
}

export interface BookingRequestList {
  pending: PendingBooking[];
  reschedules: RescheduleRequestRow[];
  unread_notifications: number;
}

export type ConfirmResult =
  | { kind: "confirmed"; appointment: PendingBooking }
  | { kind: "chooser"; candidates: BookingCandidate[] };

export interface BookingAlert {
  id: string;
  type: string;
  body: string;
  read_at: string | null;
  created_at: string | null;
}

export interface BookingAlerts {
  pending_requests: number;
  unread: number;
  items: BookingAlert[];
}

export const bookingRequestsApi = {
  list(): Promise<BookingRequestList> {
    return apiClient.get<BookingRequestList>("/booking-requests");
  },

  alerts(): Promise<BookingAlerts> {
    return apiClient.get<BookingAlerts>("/booking-alerts");
  },

  markAlertsRead(): Promise<{ read: boolean }> {
    return apiClient.post<{ read: boolean }>("/booking-alerts/read", {});
  },

  async confirm(
    id: string,
    body: { patient_id?: string; create_new?: boolean; appointment_type: string }
  ): Promise<ConfirmResult> {
    try {
      const appointment = await apiClient.post<PendingBooking>(
        `/booking-requests/${id}/confirm`,
        body
      );
      return { kind: "confirmed", appointment };
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const payload = error.payload as { candidates?: BookingCandidate[] } | null;
        return { kind: "chooser", candidates: payload?.candidates ?? [] };
      }
      throw error;
    }
  },

  cancel(id: string, reason?: string): Promise<PendingBooking> {
    return apiClient.post<PendingBooking>(`/booking-requests/${id}/cancel`, { reason });
  },

  manageLink(id: string): Promise<{ manage_path: string; expires_at: string }> {
    return apiClient.post<{ manage_path: string; expires_at: string }>(
      `/booking-requests/${id}/manage-token`,
      {}
    );
  },

  approve(id: string): Promise<PendingBooking> {
    return apiClient.post<PendingBooking>(`/reschedule-requests/${id}/approve`, {});
  },

  reject(id: string): Promise<{ id: string; status: string }> {
    return apiClient.post<{ id: string; status: string }>(
      `/reschedule-requests/${id}/reject`,
      {}
    );
  },
};
