import type { Appointment } from "@/types";
import type { Locale } from "@/lib/i18n/formatters";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";

export function formatAppointmentServiceLine(
  appointment: Appointment,
  locale: Locale,
  formatCurrency: (amount: number) => string
): string | null {
  if (!appointment.service) {
    return null;
  }
  const name = pickLocalizedTreatmentName(appointment.service, locale);
  if (appointment.fee == null || appointment.fee === "") {
    return name;
  }
  const fee =
    typeof appointment.fee === "number" ? appointment.fee : Number.parseFloat(String(appointment.fee));
  if (Number.isNaN(fee)) {
    return name;
  }
  return `${name} · ${formatCurrency(fee)}`;
}
