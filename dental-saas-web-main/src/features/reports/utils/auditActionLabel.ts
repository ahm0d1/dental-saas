/** i18n key under reports.auditActions.* */
export function auditActionTranslationKey(action: string): string {
  return `reports.auditActions.${action}`;
}

const FALLBACK_LABELS: Record<string, string> = {
  treatment_tooth_price_changed: "Treatment tooth price changed",
  treatment_template_default_price_changed: "Treatment template default price changed",
  clinic_working_hours_changed: "Clinic working hours changed",
  clinic_role_permissions_changed: "Role permissions changed",
  staff_role_changed: "Staff role changed",
  staff_active_status_changed: "Staff active status changed",
  patient_import: "Patients imported from Excel",
};

export function auditActionFallbackLabel(action: string): string {
  return FALLBACK_LABELS[action] ?? action;
}
