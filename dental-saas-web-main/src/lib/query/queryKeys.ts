export const queryKeys = {
  services: {
    all: ["services"] as const,
    list: (kind: string, search?: string) => [...queryKeys.services.all, kind, search ?? ""] as const,
  },
  appointments: {
    all: ["appointments"] as const,
    lists: () => [...queryKeys.appointments.all, "list"] as const,
    list: (filters: Record<string, unknown>) =>
      [...queryKeys.appointments.lists(), filters] as const,
    doctorDay: (doctorId: string, date: string) =>
      [...queryKeys.appointments.all, "doctor-day", doctorId, date] as const,
  },
  doctorAvailability: {
    all: ["doctor-availability"] as const,
    window: (dateFrom: string, dateTo: string) =>
      [...queryKeys.doctorAvailability.all, dateFrom, dateTo] as const,
  },
  waitingPatients: {
    all: ["waiting-patients"] as const,
    doctor: (doctorId: string) => [...queryKeys.waitingPatients.all, doctorId] as const,
    checkedInList: (doctorId: string, filters: Record<string, string | number | boolean | null | undefined>) =>
      [...queryKeys.waitingPatients.doctor(doctorId), "checked-in", filters] as const,
    inVisitList: (doctorId: string, filters: Record<string, string | number | boolean | null | undefined>) =>
      [...queryKeys.waitingPatients.doctor(doctorId), "in-visit", filters] as const,
  },
  unresolvedVisits: {
    all: ["unresolved-visits"] as const,
    list: (filters: Record<string, unknown>) =>
      [...queryKeys.unresolvedVisits.all, "list", filters] as const,
  },
  clinicHours: {
    all: ["clinic-working-hours"] as const,
  },
  patients: {
    all: ["patients"] as const,
    treatments: (patientId: string) => [...queryKeys.patients.all, patientId, "treatments"] as const,
    odontogram: (patientId: string) => [...queryKeys.patients.all, patientId, "odontogram"] as const,
    toothNotes: (patientId: string) => [...queryKeys.patients.all, patientId, "tooth-notes"] as const,
  },
  patientTreatments: {
    all: ["patient-treatment"] as const,
    detail: (treatmentId: string) => [...queryKeys.patientTreatments.all, treatmentId] as const,
    invoiceSummary: (treatmentId: string) =>
      [...queryKeys.patientTreatments.all, treatmentId, "invoice-summary"] as const,
  },
  invoices: {
    all: ["invoices"] as const,
    byPatient: (patientId: string) => [...queryKeys.invoices.all, "patient", patientId] as const,
  },
  doctors: {
    all: ["doctors"] as const,
    list: (day?: string) => [...queryKeys.doctors.all, "list", day ?? ""] as const,
  },
  labWorks: {
    all: ["lab-works"] as const,
    summary: () => [...queryKeys.labWorks.all, "summary"] as const,
  },
  waitlist: {
    all: ["waitlist"] as const,
    lists: () => [...queryKeys.waitlist.all, "list"] as const,
    list: (filters: Record<string, unknown>) =>
      [...queryKeys.waitlist.lists(), filters] as const,
  },
  prescriptions: {
    all: ["prescriptions"] as const,
    template: () => [...queryKeys.prescriptions.all, "template"] as const,
  },
  treasury: {
    all: ["treasury"] as const,
    status: () => [...queryKeys.treasury.all, "status"] as const,
    day: (date: string) => [...queryKeys.treasury.all, "day", date] as const,
    movements: (date: string) => [...queryKeys.treasury.all, "movements", date] as const,
    history: (from: string, to: string) => [...queryKeys.treasury.all, "history", from, to] as const,
  },
  dashboard: {
    all: ["dashboard"] as const,
    overview: (scope: {
      doctorId?: string;
      canViewFinancials: boolean;
      canViewInventoryAlerts: boolean;
    }) =>
      [
        ...queryKeys.dashboard.all,
        "overview",
        scope.doctorId ?? "all-doctors",
        scope.canViewFinancials ? "financials" : "no-financials",
        scope.canViewInventoryAlerts ? "inventory-alerts" : "no-inventory-alerts",
      ] as const,
  },
};
