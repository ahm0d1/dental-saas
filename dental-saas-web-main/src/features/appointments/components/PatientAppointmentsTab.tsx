"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Appointment } from "@/types";
import { appointmentsApi } from "../api/appointmentsApi";
import { useEnumLabels, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import Badge from "@/components/ui/badge/Badge";
import ToothSpinner from "@/components/common/ToothSpinner";
import { AppointmentFormModal } from "./AppointmentFormModal";
import { AppointmentDetailModal } from "./AppointmentDetailModal";
import { AppointmentStatusModal } from "./AppointmentStatusModal";
import { AppointmentDeleteModal } from "./AppointmentDeleteModal";
import { CalenderIcon, PlusIcon, UserIcon, TimeIcon } from "@/icons";
import { formatAppointmentServiceLine } from "../utils/formatAppointmentServiceLine";

interface PatientAppointmentsTabProps {
  patientId: string;
  scheduleRequest?: {
    key: number;
    treatmentIds: string[];
  } | null;
  onScheduleHandled?: () => void;
}

export const PatientAppointmentsTab: React.FC<PatientAppointmentsTabProps> = ({
  patientId,
  scheduleRequest,
  onScheduleHandled,
}) => {
  const { t, formatDate, formatCurrency, locale } = useLocale();
  const { getLabel } = useEnumLabels();
  const { toast } = useToast();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [statusAppointment, setStatusAppointment] = useState<Appointment | null>(null);
  const [deleteAppointment, setDeleteAppointment] = useState<Appointment | null>(null);

  const fetchAppointments = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await appointmentsApi.getAppointments({
        patient_id: patientId,
        per_page: 50,
      });
      setAppointments(res.items);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("patientProfile.appointmentsLoadFailed", "Failed to load patient appointments"));
    } finally {
      setIsLoading(false);
    }
  }, [patientId, t, toast]);

  useEffect(() => {
    fetchAppointments();
  }, [fetchAppointments]);

  useEffect(() => {
    if (!scheduleRequest) return;
    setIsCreateModalOpen(true);
    onScheduleHandled?.();
  }, [scheduleRequest, onScheduleHandled]);

  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case "completed":
        return "success";
      case "pending_confirmation":
        return "warning";
      case "scheduled":
        return "info";
      case "expired":
        return "light";
      case "in_progress":
        return "warning";
      case "cancelled":
        return "error";
      case "no_show":
        return "warning";
      default:
        return "light";
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-sm text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
        <ToothSpinner size={24} />
        <span>{t("patientProfile.loadingAppointments", "Loading patient appointment history...")}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Schedule Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            {t("patientProfile.appointmentHistory", "Appointment History")}
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("patientProfile.appointmentsSubtitle", "Showing all past and upcoming visits scheduled for this patient.")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 shadow-theme-xs transition-colors shrink-0"
        >
          <PlusIcon className="w-4 h-4 fill-current shrink-0" />
          <span>{t("patientProfile.scheduleAppointment", "Schedule Appointment")}</span>
        </button>
      </div>

      {/* Appointment Table / Cards */}
      {appointments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-12 text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-400 mb-3">
            <CalenderIcon className="w-6 h-6 fill-current" />
          </div>
          <h4 className="text-base font-semibold text-gray-900 dark:text-white">{t("patientProfile.noAppointmentsTitle", "No Appointments Found")}</h4>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
            {t("patientProfile.noAppointmentsDescription", "No past or upcoming appointments have been scheduled for this patient yet.")}
          </p>
          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 transition-colors"
          >
            <PlusIcon className="w-4 h-4 fill-current shrink-0" />
            <span>{t("patientProfile.scheduleFirst", "Schedule First Appointment")}</span>
          </button>
        </div>
      ) : (
        <div className="dental-table-shell">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="dental-table">
              <thead className="dental-table-head">
                <tr>
                  <th className="dental-table-th">{t("patientProfile.dateTime", "Date & Time")}</th>
                  <th className="dental-table-th">{t("dashboard.doctor", "Doctor")}</th>
                  <th className="dental-table-th">{t("patientProfile.typeVisit", "Type / Visit")}</th>
                  <th className="dental-table-th">{t("patientProfile.duration", "Duration")}</th>
                  <th className="dental-table-th">{t("patientProfile.status", "Status")}</th>
                  <th className="dental-table-th">{t("patientProfile.actions", "Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {appointments.map((app, rowIdx) => (
                  <tr
                    key={app.id}
                    className={`dental-table-row ${rowIdx % 2 === 1 ? "dental-table-row-alt" : ""}`}
                  >
                    <td className="dental-table-td font-medium">
                      <div className="flex items-center gap-2">
                        <span>{formatDate(app.scheduled_at)}</span>
                      </div>
                    </td>
                    <td className="dental-table-td text-xs text-gray-500">
                      <div className="flex items-center gap-1.5">
                        <span>{app.doctor?.name || t("patientProfile.unassigned", "Unassigned")}</span>
                      </div>
                    </td>
                    <td className="dental-table-td text-xs">
                      {app.treatment_sessions && app.treatment_sessions.length > 0 ? (
                        <span className="font-medium text-brand-500 dark:text-blue-light-300">
                          {app.treatment_sessions.length} {t("patientProfile.treatmentSessions", "treatment sessions")}
                        </span>
                      ) : (
                        <span>
                          {formatAppointmentServiceLine(app, locale, formatCurrency) ||
                            getLabel("appointmentType", app.appointment_type || "consultation")}
                        </span>
                      )}
                    </td>
                    <td className="dental-table-td text-xs text-gray-500">
                      <div className="flex items-center gap-1">
                        <span>{app.duration_minutes} {t("dashboard.mins", "mins")}</span>
                      </div>
                    </td>
                    <td className="dental-table-td">
                      <Badge size="sm" color={getStatusBadgeColor(app.status)}>
                        {getLabel("appointmentStatus", app.status)}
                      </Badge>
                    </td>
                    <td className="dental-table-td text-end">
                      <button
                        type="button"
                        onClick={() => setSelectedAppointment(app)}
                        className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium text-brand-500 hover:bg-blue-light-50 dark:text-brand-400 dark:hover:bg-brand-500/10 transition-colors"
                      >
                        {t("patientProfile.viewDetails", "View Details")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Schedule Appointment Modal with Locked Patient ID */}
      <AppointmentFormModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
        }}
        initialPatientId={patientId}
        onSuccess={fetchAppointments}
      />

      {/* Appointment Detail Modal */}
      {selectedAppointment && (
        <AppointmentDetailModal
          isOpen={!!selectedAppointment}
          onClose={() => setSelectedAppointment(null)}
          appointmentId={selectedAppointment.id}
          onChangeStatus={(appointment) => {
            setSelectedAppointment(null);
            setStatusAppointment(appointment);
          }}
          onDelete={(appointment) => {
            setSelectedAppointment(null);
            setDeleteAppointment(appointment);
          }}
        />
      )}

      <AppointmentStatusModal
        isOpen={!!statusAppointment}
        onClose={() => setStatusAppointment(null)}
        appointment={statusAppointment}
        onSuccess={fetchAppointments}
      />

      <AppointmentDeleteModal
        isOpen={!!deleteAppointment}
        onClose={() => setDeleteAppointment(null)}
        appointment={deleteAppointment}
        onSuccess={fetchAppointments}
      />
    </div>
  );
};
