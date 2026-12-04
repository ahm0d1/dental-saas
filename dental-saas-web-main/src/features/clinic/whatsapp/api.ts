import { apiClient } from "@/lib/api";

export interface ClinicWhatsappAccount {
  session_name: string;
  status: string;
  phone_masked: string | null;
  enabled: boolean;
  confirmation_enabled: boolean;
  reminder_enabled: boolean;
  last_status_at: string | null;
  last_error: string | null;
}

export interface ClinicWhatsappUsage {
  used: number;
  limit: number | null;
  remaining: number | null;
  unlimited: boolean;
  confirmations: number;
  reminders: number;
  failed: number;
}

export interface ClinicWhatsappMessage {
  id: string;
  type: string;
  status: string;
  phone_masked: string | null;
  scheduled_at: string | null;
  sent_at: string | null;
  skip_reason: string | null;
  error: string | null;
}

export interface ClinicWhatsappOverview {
  configured: boolean;
  server_enabled: boolean;
  /** First switch that stops this clinic's messages, or null when sending is on. */
  sending_blocked_by: string | null;
  account: ClinicWhatsappAccount | null;
  usage: ClinicWhatsappUsage;
  messages: ClinicWhatsappMessage[];
}

export const clinicWhatsappApi = {
  show(): Promise<ClinicWhatsappOverview> {
    return apiClient.get<ClinicWhatsappOverview>("/clinic/whatsapp");
  },
  connect(): Promise<ClinicWhatsappOverview> {
    return apiClient.post<ClinicWhatsappOverview>("/clinic/whatsapp/connect");
  },
  refresh(): Promise<ClinicWhatsappOverview> {
    return apiClient.post<ClinicWhatsappOverview>("/clinic/whatsapp/refresh");
  },
  qr(): Promise<{ image: string }> {
    return apiClient.get<{ image: string }>("/clinic/whatsapp/qr");
  },
  logout(): Promise<ClinicWhatsappOverview> {
    return apiClient.post<ClinicWhatsappOverview>("/clinic/whatsapp/logout", { confirm: true });
  },
};
