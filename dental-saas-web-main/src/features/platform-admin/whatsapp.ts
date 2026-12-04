export interface WhatsappSettings {
  enabled: boolean;
  confirmation_enabled: boolean;
  reminder_enabled: boolean;
  confirmation_template: string;
  reminder_template: string;
}

export interface WhatsappOverview {
  server_enabled: boolean;
  configured: boolean;
  /** Where WAHA posts status changes and receipts; must be the public API URL. */
  webhook_url: string;
  settings: WhatsappSettings;
  range: { from: string; to: string };
  totals: {
    messages: number;
    confirmations: number;
    reminders: number;
    cancellations: number;
    rejections: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
  };
  sessions: {
    connected: number;
    disconnected: number;
    disabled: number;
  };
}

export interface WhatsappClinicRow {
  tenant_id: string;
  clinic_name: string;
  phone_masked: string | null;
  session_name: string | null;
  connection_status: string;
  enabled: boolean;
  confirmation_enabled: boolean;
  reminder_enabled: boolean;
  monthly_limit: number | null;
  messages: number;
  confirmations: number;
  reminders: number;
  cancellations: number;
  rejections: number;
  failed: number;
  last_message_at: string | null;
  last_error: string | null;
  /** First switch that stops this clinic's messages, or null when sending is on. */
  sending_blocked_by: string | null;
}

export interface WhatsappAccountState {
  tenant_id: string;
  session_name: string;
  phone_masked: string | null;
  connection_status: string;
  enabled: boolean;
  confirmation_enabled: boolean;
  reminder_enabled: boolean;
  monthly_limit: number | null;
  last_error: string | null;
}

export interface WhatsappMessageRow {
  id: string;
  appointment_id: string | null;
  type: "confirmation" | "reminder" | "cancellation" | "rejection";
  status: string;
  phone_masked: string | null;
  scheduled_at: string | null;
  sent_at: string | null;
  skip_reason: string | null;
  error: string | null;
  attempts: number;
}
