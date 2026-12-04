"use client";

import React, { use, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";
import { ErrorState } from "@/components/common/ErrorState";
import { NavTabs } from "@/components/common/NavTabs";
import { Modal } from "@/components/ui/modal";
import Badge from "@/components/ui/badge/Badge";
import { useEnumLabels, useLocale, usePermissions, useCan } from "@/hooks";
import { MedicalHistoryDisplay } from "@/features/patients/components/MedicalHistoryDisplay";
import { DocsIcon } from "@/icons";
import { ApiError } from "@/lib/api";
import { Doctor, Patient, PatientTreatment, PatientTreatmentStatus } from "@/types";
import { patientsApi } from "@/features/patients/api/patientsApi";
import { patientBirthLabel } from "@/features/patients/utils/patientBirthLabel";
import { doctorsApi } from "@/features/doctors/api/doctorsApi";
import { toothRecordsApi } from "@/features/odontogram/api/toothRecordsApi";
import { toothNotesApi } from "@/features/odontogram/api/toothNotesApi";
import { MedicalRecordPanel } from "@/features/odontogram/components/MedicalRecordPanel";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { CreateTreatmentForm } from "@/features/treatments/components/CreateTreatmentForm";
import { PlannedTreatmentsSection } from "@/features/treatments/components/PlannedTreatmentsSection";
import { TreatmentCard } from "@/features/treatments/components/TreatmentCard";
import { clinicalStatusOf, pickNextTreatment, sortByExecutionOrder } from "@/features/treatments/utils/toothTreatmentStatus";
import { displayTotalPrice } from "@/features/treatments/utils/treatmentFormUtils";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { PatientAppointmentsTab } from "@/features/appointments/components/PatientAppointmentsTab";
import { VisitActionBar } from "@/features/appointments/components/VisitActionBar";
import { AppointmentFormModal } from "@/features/appointments/components/AppointmentFormModal";
import { PatientInvoicesTab } from "@/features/invoices/components/PatientInvoicesTab";
import { PatientRefundsTab } from "@/features/refunds/components/PatientRefundsTab";
import { InvoiceDetailModal } from "@/features/invoices/components/InvoiceDetailModal";
import { CalenderIcon } from "@/icons";
import { PatientXrayScansSection } from "@/features/patients/components/PatientXrayScansSection";
import { PatientLabWorksTab } from "@/features/lab-works/components/LabWorksList";
import { PatientPrescriptionsTab } from "@/features/prescriptions/components/PatientPrescriptionsTab";
import { visibleProfileTabs } from "./profileTabs";

const profileTabs = ["overview", "treatments", "odontogram", "appointments", "invoices", "refunds", "labWorks", "prescriptions"] as const;
type ProfileTab = (typeof profileTabs)[number];

function profileTabFromQuery(value: string | null): ProfileTab | null {
  return profileTabs.find((tab) => tab === value) ?? null;
}

const statuses: PatientTreatmentStatus[] = ["planned", "in_progress", "on_hold", "completed", "cancelled", "failed"];

export default function PatientProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: patientId } = use(params);
  const searchParams = useSearchParams();
  const { t, formatCurrency, formatDate } = useLocale();
  const { getLabel } = useEnumLabels();
  const { canCreateToothRecord, canViewMedicalHistory, canRefundInvoice } = usePermissions();
  const canViewLabWorks = useCan("labWork:view");
  const canViewPrescriptions = useCan("prescription:view");
  const queryClient = useQueryClient();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [activeTab, setActiveTab] = useState<ProfileTab>(
    () => profileTabFromQuery(searchParams.get("tab")) ?? "odontogram"
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  // Modals & Selection
  const [isTreatmentModalOpen, setIsTreatmentModalOpen] = useState(false);
  const [isAppointmentModalOpen, setIsAppointmentModalOpen] = useState(false);
  const [appointmentTreatmentIds, setAppointmentTreatmentIds] = useState<string[]>([]);
  const [treatmentInvoiceId, setTreatmentInvoiceId] = useState<string | null>(null);

  const requestedTab = searchParams.get("tab");
  const invoiceFromQuery = searchParams.get("invoice");

  const openPatientInvoice = useCallback((invoiceId: string) => {
    setActiveTab("invoices");
    setTreatmentInvoiceId(invoiceId);
  }, []);

  useEffect(() => {
    const requested = profileTabFromQuery(requestedTab);
    if (requested) setActiveTab(requested);
  }, [patientId, requestedTab]);

  useEffect(() => {
    if (!invoiceFromQuery) return;
    setActiveTab("invoices");
    setTreatmentInvoiceId(invoiceFromQuery);
  }, [patientId, invoiceFromQuery]);

  const treatmentsQuery = useQuery({
    queryKey: queryKeys.patients.treatments(patientId),
    queryFn: async () => {
      const treatmentsData = await patientTreatmentsApi.getPatientTreatments(patientId, { per_page: 100 });
      return treatmentsData.items;
    },
  });

  const treatments = treatmentsQuery.data ?? [];
  const nextTreatment = useMemo(() => pickNextTreatment(treatments), [treatments]);

  const odontogramQuery = useQuery({
    queryKey: queryKeys.patients.odontogram(patientId),
    queryFn: () => toothRecordsApi.getOdontogram(patientId),
    enabled: activeTab === "odontogram",
  });

  const toothNotesQuery = useQuery({
    queryKey: queryKeys.patients.toothNotes(patientId),
    queryFn: () => toothNotesApi.list(patientId),
    enabled: activeTab === "odontogram",
  });

  const teethByNumber = odontogramQuery.data?.teeth ?? {};

  const refreshTreatmentData = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.patients.treatments(patientId) });
    await queryClient.invalidateQueries({ queryKey: queryKeys.patients.odontogram(patientId) });
  }, [queryClient, patientId]);

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const patientData = await patientsApi.getPatient(patientId);
      setPatient(patientData);
    } catch (err) {
      if (err instanceof ApiError) setErrorState({ message: err.message, statusCode: err.status });
      else setErrorState({ message: t("patientProfile.loadFailed", "Failed to load patient profile") });
    } finally {
      setIsLoading(false);
    }
  }, [patientId, t]);

  useEffect(() => {
    fetchProfile();
    doctorsApi.getDoctors().then(setDoctors).catch(() => setDoctors([]));
  }, [fetchProfile]);

  const isOdontogramLoading = odontogramQuery.isLoading && !odontogramQuery.data;

  const refreshOdontogramPanel = useCallback(async () => {
    await refreshTreatmentData();
  }, [refreshTreatmentData]);

  const grouped = useMemo(() => {
    return statuses.reduce<Record<PatientTreatmentStatus, PatientTreatment[]>>((acc, status) => {
      acc[status] = treatments.filter((treatment) => clinicalStatusOf(treatment) === status);
      return acc;
    }, {} as Record<PatientTreatmentStatus, PatientTreatment[]>);
  }, [treatments]);

  if (errorState) return <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchProfile} />;

  const visitAppointmentId = searchParams.get("appointment");
  const profileTabLabels: Record<string, string> = {
    overview: t("patientProfile.overview", "Patient Information"),
    odontogram: t("patientProfile.medicalRecord", "Medical Record"),
    appointments: t("patientProfile.appointmentHistory", "Appointment History"),
    invoices: t("patientProfile.invoicesBilling", "Invoices & Billing"),
    refunds: t("patientProfile.refunds", "Refunds"),
    labWorks: t("labWorks.patientTab", "Lab works"),
    prescriptions: t("prescriptions.patientTab", "Prescriptions"),
  };

  return (
    <div className="space-y-6">
      <VisitActionBar appointmentId={visitAppointmentId} />
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {patient?.full_name || t("patientProfile.title", "Patient Profile")}
          </h1>
          {patient?.whatsapp_opt_out ? (
            <div className="mt-1">
              <Badge color="warning" size="sm">{t("patients.whatsappOptedOutBadge", "No WhatsApp messages")}</Badge>
            </div>
          ) : null}
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {isLoading ? (
              t("common.loading", "Loading...")
            ) : (
              <>
                <span dir="ltr">{patient?.phone || "-"}</span>
                {" | "}
                {patient?.date_of_birth ? t("patientProfile.dob", "DOB") : t("patients.age", "Age")}:{" "}
                <span>
                  {patientBirthLabel(patient, formatDate, (years) =>
                    t("patients.ageYearsValue", "{years} years").replace("{years}", String(years)),
                  )}
                </span>
              </>
            )}
          </p>
        </div>
      </div>

      <NavTabs
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as typeof activeTab)}
        ariaLabel={t("patientProfile.tabs", "Patient profile sections")}
        tabs={visibleProfileTabs({
          canRefundInvoice,
          canViewLabWorks,
          canViewPrescriptions,
        }).map((id) => ({ id, label: profileTabLabels[id] }))}
      />

      {/* TAB 1: Overview / Patient Info */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          <Panel title={t("patientProfile.patientInfo", "Patient Information")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <InfoField label={t("patients.fullName", "Full Name")} value={patient?.full_name} />
              <InfoField label={t("patients.phone", "Phone")} value={patient?.phone} />
              <InfoField label={t("patients.gender", "Gender")} value={patient?.gender ? getLabel("gender", patient.gender) : "—"} />
              <InfoField
                label={patient?.date_of_birth ? t("patients.dateOfBirth", "Date of Birth") : t("patients.age", "Age")}
                value={patientBirthLabel(patient, formatDate, (years) =>
                  t("patients.ageYearsValue", "{years} years").replace("{years}", String(years)),
                )}
              />
              <div className="sm:col-span-2">
                <InfoField
                  label={t("patients.address", "Address")}
                  value={patient?.address?.trim() ? patient.address : "—"}
                />
              </div>
            </div>

            {patient?.notes?.trim() && (
              <div className="mt-4 rounded-lg border border-gray-100 bg-gray-50/80 px-4 py-3 dark:border-gray-800 dark:bg-gray-800/40">
                <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                  {t("patients.notes", "Notes")}
                </p>
                <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line">
                  {patient.notes}
                </p>
              </div>
            )}

            <div className="mt-6 pt-5 border-t border-gray-100 dark:border-gray-800">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                  <DocsIcon className="w-5 h-5 fill-current text-brand-500 shrink-0" />
                  {t("patients.medicalHistory", "Medical History")}
                </h3>
                {!canViewMedicalHistory && (
                  <span className="text-xs text-amber-600 dark:text-amber-400">
                    {t("patients.restrictedReceptionist", "(Restricted for Receptionist)")}
                  </span>
                )}
              </div>
              <MedicalHistoryDisplay
                medicalHistory={patient?.medical_history}
                restricted={!canViewMedicalHistory}
              />
            </div>
          </Panel>

          {canCreateToothRecord && (
            <Panel title={t("patients.xraySectionTitle", "X-ray / Scans")}>
              <PatientXrayScansSection patientId={patientId} showHeading={false} />
            </Panel>
          )}
        </div>
      )}

      {/* TAB 2: Treatment Plan (Multi-visit Tracking) */}
      {activeTab === "treatments" && (
        <div className="space-y-6">
          <NextTreatmentCard
            treatment={nextTreatment}
            onScheduleAppointment={() => {
              if (!nextTreatment) return;
              setAppointmentTreatmentIds([nextTreatment.id]);
              setIsAppointmentModalOpen(true);
            }}
          />
          <TreatmentSection
            patientId={patientId}
            title={t("patientProfile.currentTreatment", "Current In-Progress Treatments")}
            treatments={sortByExecutionOrder(grouped.in_progress || [])}
            formatCurrency={formatCurrency}
            onRefresh={refreshTreatmentData}
            onOpenInvoice={openPatientInvoice}
            doctors={doctors}
          />
          <PlannedTreatmentsSection
            patientId={patientId}
            title={t("patientProfile.plannedTreatments", "Planned Treatments")}
            treatments={grouped.planned || []}
            onRefresh={refreshTreatmentData}
          />
          <TreatmentSection
            patientId={patientId}
            title={t("patientProfile.completedTreatments", "Completed Treatments")}
            treatments={grouped.completed || []}
            formatCurrency={formatCurrency}
            onRefresh={refreshTreatmentData}
            onOpenInvoice={openPatientInvoice}
            doctors={doctors}
          />
          <TreatmentSection
            patientId={patientId}
            title={t("patientProfile.failedCancelled", "Failed / cancelled")}
            treatments={[...(grouped.failed || []), ...(grouped.cancelled || [])]}
            formatCurrency={formatCurrency}
            onRefresh={refreshTreatmentData}
            onOpenInvoice={openPatientInvoice}
            doctors={doctors}
          />
        </div>
      )}

      <InvoiceDetailModal
        isOpen={!!treatmentInvoiceId}
        onClose={() => setTreatmentInvoiceId(null)}
        invoiceId={treatmentInvoiceId}
        onChanged={refreshTreatmentData}
      />

      {/* TAB 3: Medical Record (Odontogram + Per-tooth Timeline) */}
      {activeTab === "odontogram" && (
        <MedicalRecordPanel
          patientId={patientId}
          teethByNumber={teethByNumber}
          isLoading={isOdontogramLoading}
          appointmentId={visitAppointmentId}
          patientTreatments={treatments}
          toothNotes={toothNotesQuery.data ?? []}
          onRefresh={refreshOdontogramPanel}
          chartMaxWidthPx={360}
          patientAge={patient ? (patient.age ?? null) : undefined}
        />
      )}

      {/* TAB 4: Appointment History */}
      {activeTab === "appointments" && (
        <PatientAppointmentsTab patientId={patientId} />
      )}

      {/* TAB 5: Invoices & Billing */}
      {activeTab === "invoices" && (
        <PatientInvoicesTab patientId={patientId} />
      )}

      {activeTab === "refunds" && (
        <PatientRefundsTab patientId={patientId} onOpenInvoice={openPatientInvoice} />
      )}

      {activeTab === "labWorks" && canViewLabWorks && (
        <PatientLabWorksTab patientId={patientId} patientName={patient?.full_name} />
      )}

      {activeTab === "prescriptions" && canViewPrescriptions && (
        <PatientPrescriptionsTab
          patientId={patientId}
          patientName={patient?.full_name ?? ""}
          appointmentId={visitAppointmentId}
        />
      )}

      <AppointmentFormModal
        isOpen={isAppointmentModalOpen}
        onClose={() => {
          setIsAppointmentModalOpen(false);
          setAppointmentTreatmentIds([]);
        }}
        initialPatientId={patientId}
        onSuccess={() => {
          void fetchProfile();
          void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all });
        }}
      />

      {/* Recommend Treatment Modal */}
      <RecommendTreatmentModal
        patientId={patientId}
        appointmentId={visitAppointmentId}
        isOpen={isTreatmentModalOpen}
        onClose={() => setIsTreatmentModalOpen(false)}
        onSaved={() => undefined}
      />

    </div>
  );
}

function NextTreatmentCard({
  treatment,
  onScheduleAppointment,
}: {
  treatment: PatientTreatment | null;
  onScheduleAppointment: () => void;
}) {
  const { t, locale, formatDateTime } = useLocale();
  const sessions = treatment?.sessions || [];
  const nextSession = sessions.find((session) => session.status === "scheduled");
  const teeth = treatment?.tooth_numbers || [];
  const treatmentName = treatment?.template
    ? pickLocalizedTreatmentName(treatment.template, locale)
    : t("appointments.linkedTreatment", "Treatment");

  return (
    <div className="rounded-xl border border-brand-100 bg-brand-50/70 p-5 dark:border-brand-900/50 dark:bg-brand-950/20 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">
            {t("patientProfile.nextTreatment", "Next Treatment")}
          </span>
          {treatment && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300">
              {sessions.filter((session) => session.status === "completed").length}{" "}
              {t("patientProfile.sessions", "sessions")}
            </span>
          )}
        </div>

        {treatment ? (
          <div className="mt-3 space-y-1">
            <h3 className="font-bold text-gray-900 dark:text-white">
              {treatmentName}
              {teeth.length ? ` (${teeth.map((n) => formatChartToothLabel(n)).join(", ")})` : ""}
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-300">
              {nextSession
                ? `${t("patientProfile.nextSession", "Next session")}: ${formatDateTime(nextSession.session_date)}`
                : t("patientProfile.noUpcomingSession", "No upcoming session")}
            </p>
            {(treatment.dentist || treatment.doctor) && (
              <p className="text-xs text-gray-500">
                {t("dashboard.doctor", "Doctor")}: {(treatment.dentist || treatment.doctor)?.name}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-xs text-gray-600 dark:text-gray-400">
              {t("patientProfile.noActiveTreatment", "No active treatment scheduled for this patient.")}
            </p>
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-brand-200/50 dark:border-brand-900/40">
        <button
          type="button"
          onClick={onScheduleAppointment}
          disabled={!treatment}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-brand-500 hover:bg-brand-600 rounded-lg shadow-2xs transition-colors disabled:opacity-50"
        >
          <CalenderIcon className="w-6 h-6 fill-current" />
          <span>{t("patientProfile.scheduleVisit", "Schedule Visit Appointment")}</span>
        </button>
      </div>
    </div>
  );
}

function TreatmentSection({
  patientId,
  title,
  treatments,
  formatCurrency,
  onRefresh,
  onOpenInvoice,
  doctors = [],
}: {
  patientId: string;
  title: string;
  treatments: PatientTreatment[];
  formatCurrency: (amount: number) => string;
  onRefresh: () => void | Promise<void>;
  onOpenInvoice?: (invoiceId: string) => void;
  doctors?: Doctor[];
}) {
  const { t } = useLocale();

  return (
    <Panel title={title}>
      {treatments.length === 0 ? (
        <p className="text-xs text-gray-500 italic py-2">{t("patientProfile.noTreatmentsInSection", "No treatments in this section.")}</p>
      ) : (
        <div className="space-y-4">
          {treatments.map((treatment) => {
            const teeth = treatment.tooth_numbers || [];

            return (
              <TreatmentCard
                key={treatment.id}
                patientId={patientId}
                treatment={treatment}
                doctors={doctors}
                onRefresh={onRefresh}
                showManagementActions
                onOpenInvoice={onOpenInvoice}
                extraMeta={
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                    {teeth.length > 0 && (
                      <span className="rounded-md border border-brand-100 bg-brand-50 px-2 py-0.5 font-mono font-semibold text-brand-700 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-300">
                        {teeth.map((n) => formatChartToothLabel(n)).join(" · ")}
                      </span>
                    )}
                    <Badge color="light" size="sm">{t(`patientProfile.priorityValue.${treatment.priority}`, treatment.priority)}</Badge>
                    <Badge color={treatment.financial_status === "paid" ? "success" : "light"} size="sm">
                      {t(`patientProfile.financial.${treatment.financial_status}`, treatment.financial_status)}
                    </Badge>
                    {treatment.consent_status && (
                      <Badge color="light" size="sm">{t(`patientProfile.consent.${treatment.consent_status}`, treatment.consent_status.replaceAll("_", " "))}</Badge>
                    )}
                    <span className="font-semibold text-gray-700 dark:text-gray-300">
                      {formatCurrency(displayTotalPrice(treatment))}
                    </span>
                    {treatment.diagnosis && <span>{t("patientProfile.diagnosis", "Diagnosis")}: {treatment.diagnosis}</span>}
                  </div>
                }
              />
            );
          })}
        </div>
      )}
    </Panel>
  );
}

function RecommendTreatmentModal({
  patientId,
  appointmentId,
  isOpen,
  onClose,
  onSaved,
}: {
  patientId: string;
  appointmentId?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("patientProfile.recommendTreatment", "Recommend Treatment")}
      className="max-w-2xl p-6"
    >
      <CreateTreatmentForm
        patientId={patientId}
        entryPoint="patient"
        appointmentId={appointmentId}
        onSuccess={() => {
          onSaved();
          onClose();
        }}
        onCancel={onClose}
      />
    </Modal>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
      <h2 className="mb-4 text-base font-bold text-gray-900 dark:text-white">{title}</h2>
      {children}
    </section>
  );
}

function InfoField({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-gray-100 bg-gray-50/50 px-3.5 py-2.5 dark:border-gray-800 dark:bg-gray-800/30">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-gray-900 dark:text-white">{value || "—"}</p>
    </div>
  );
}
