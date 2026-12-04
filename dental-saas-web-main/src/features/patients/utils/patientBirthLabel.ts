export function patientBirthLabel(
  patient: { date_of_birth?: string | null; age?: number | null; age_years?: number | null } | null | undefined,
  formatDate: (value: string) => string,
  yearsLabel: (years: number) => string,
): string {
  if (!patient) return "—";
  if (patient.date_of_birth) return formatDate(patient.date_of_birth);
  const years = patient.age ?? patient.age_years;
  if (years == null) return "—";
  return yearsLabel(years);
}
