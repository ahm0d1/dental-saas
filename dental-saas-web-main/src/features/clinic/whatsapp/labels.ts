type Translate = (path: string, fallback?: string) => string;

/** Every skip_reason the API can return on a WhatsApp message. */
export const WHATSAPP_SKIP_REASONS = [
  "waiting_session",
  "waha_unavailable",
  "session_disconnected",
  "interrupted",
  "ambiguous_timeout",
  "too_late",
  "waha_rejected",
  "unexpected_error",
  "delivery_failed",
  "invalid_phone",
  "no_opt_in",
  "no_consent",
  "whatsapp_disabled",
  "globally_disabled",
  "clinic_disabled",
  "confirmations_disabled",
  "reminders_disabled",
  "monthly_limit",
  "appointment_ineligible",
  "appointment_started",
  "appointment_cancelled",
  "appointment_rescheduled",
  "not_eligible",
  "clinic_suspended",
  "opted_out",
] as const;

/** Values of sending_blocked_by: the first switch that stops a clinic's messages. */
export const WHATSAPP_BLOCKERS = [
  "server_disabled",
  "platform_disabled",
  "clinic_suspended",
  "clinic_whatsapp_off",
  "account_disabled",
  "not_connected",
] as const;

export function whatsappStatusLabel(t: Translate, status: string | null | undefined): string {
  if (!status) return "";
  return t(`clinicWhatsapp.messageStatuses.${status}`, status);
}

/** Translated reason, or null when there is none. Unknown codes read as "Other". */
export function whatsappReasonLabel(t: Translate, reason: string | null | undefined): string | null {
  if (!reason) return null;
  if (!(WHATSAPP_SKIP_REASONS as readonly string[]).includes(reason)) {
    return t("clinicWhatsapp.skipReasons.other", "Other");
  }
  return t(`clinicWhatsapp.skipReasons.${reason}`, reason);
}

/** Translated reason sending is stopped, or null when it is on. */
export function whatsappBlockedLabel(t: Translate, blocker: string | null | undefined): string | null {
  if (!blocker) return null;
  return t(`clinicWhatsapp.blockedBy.${blocker}`, blocker);
}

/** "Waiting to send (Waiting for the clinic WhatsApp to reconnect)" */
export function whatsappStatusText(
  t: Translate,
  status: string | null | undefined,
  reason: string | null | undefined
): string {
  const label = whatsappStatusLabel(t, status);
  const why = whatsappReasonLabel(t, reason);
  return why ? `${label} (${why})` : label;
}

/** Toast after a staff cancellation of an online booking. */
export function whatsappCancelToast(
  t: Translate,
  status: string | null | undefined,
  reason: string | null | undefined
): string {
  const prefix = t("appointments.whatsappCancelledPrefix", "Cancelled. WhatsApp");
  return status ? `${prefix}: ${whatsappStatusText(t, status, reason)}` : t("appointments.cancelledToast", "Cancelled.");
}
