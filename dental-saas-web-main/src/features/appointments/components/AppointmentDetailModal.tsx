"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/modal";
import Badge from "@/components/ui/badge/Badge";
import ToothSpinner from "@/components/common/ToothSpinner";
import { ErrorState } from "@/components/common/ErrorState";
import { useEnumLabels, useLocale, useModuleEnabled, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { whatsappStatusText } from "@/features/clinic/whatsapp/labels";
import { Appointment, AppointmentStatus } from "@/types";
import { appointmentsApi } from "../api/appointmentsApi";
import { ChangeDoctorButton } from "./ChangeDoctorButton";
import { PatientArrivedButton } from "./PatientArrivedButton";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { formatAppointmentServiceLine } from "../utils/formatAppointmentServiceLine";
import { RoleGate } from "@/components/auth/RoleGate";
import { InvoiceDetailModal } from "@/features/invoices/components/InvoiceDetailModal";
import { CalenderIcon, PencilIcon, TrashBinIcon, UserIcon, TimeIcon, TaskIcon } from "@/icons";
import { AppointmentVisitPayment } from "./AppointmentVisitPayment";
import { canEditAppointment } from "../utils/canEditAppointment";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";

interface AppointmentDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  appointmentId: string | null;
  onEdit?: (appointment: Appointment) => void;
  onChangeStatus?: (appointment: Appointment) => void;
  onDelete?: (appointment: Appointment) => void;
  onAppointmentUpdated?: () => void;
}

export const AppointmentDetailModal: React.FC<AppointmentDetailModalProps> = ({
  isOpen,
  onClose,
  appointmentId,
  onEdit,
  onChangeStatus,
  onDelete,
  onAppointmentUpdated,
}) => {
  const { t, formatDateTime, formatCurrency, locale } = useLocale();
  const { getLabel } = useEnumLabels();
  const { toast } = useToast();
  const whatsappOn = useModuleEnabled("whatsapp");

  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invoiceModalId, setInvoiceModalId] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const resendWhatsapp = async (messageId: string) => {
    if (!appointmentId) return;
    setResendingId(messageId);
    try {
      const result = await appointmentsApi.resendWhatsapp(appointmentId, messageId);
      // Show the outbox status right away; the reload below confirms it.
      setAppointment((current) =>
        current
          ? {
              ...current,
              whatsapp: current.whatsapp?.map((message) =>
                message.id === messageId ? { ...message, status: result.status, skip_reason: result.skip_reason } : message
              ),
            }
          : current
      );
      toast.success(t("appointments.whatsappResendQueued", "Will be sent within 5 minutes"));
      reloadAppointment();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("appointments.whatsappResendFailed", "Could not resend the message."));
    } finally {
      setResendingId(null);
    }
  };

  const reloadAppointment = () => {
    if (!appointmentId) return;
    appointmentsApi
      .getAppointment(appointmentId)
      .then((data) => setAppointment(data))
      .catch(() => undefined);
    onAppointmentUpdated?.();
  };

  useEffect(() => {
    if (isOpen && appointmentId) {
      setIsLoading(true);
      setError(null);
      appointmentsApi
        .getAppointment(appointmentId)
        .then((data) => setAppointment(data))
        .catch((err) => setError(err.message || t("appointments.loadError", "Failed to load appointment details")))
        .finally(() => setIsLoading(false));
    } else {
      setAppointment(null);
    }
  }, [isOpen, appointmentId]);

  const patientProfileHref = useMemo(() => {
    if (!appointment) {
      return "";
    }
    const base = `/patients/${appointment.patient_id}`;
    if (appointment.status === "checked_in" || appointment.status === "in_progress") {
      return `${base}?appointment=${appointment.id}`;
    }
    return base;
  }, [appointment]);

  const linkedTreatments = useMemo(() => {
    if (!appointment?.treatment_sessions?.length) {
      return [];
    }

    const byTreatmentId = new Map<
      string,
      NonNullable<(typeof appointment.treatment_sessions)[number]["treatment"]>
    >();

    for (const session of appointment.treatment_sessions) {
      if (session.treatment && session.patient_treatment_id) {
        byTreatmentId.set(session.patient_treatment_id, session.treatment);
      }
    }

    return Array.from(byTreatmentId.values());
  }, [appointment]);

  if (!isOpen) return null;

  const getStatusBadgeColor = (status: AppointmentStatus) => {
    switch (status) {
      case "pending_confirmation":
        return "warning";
      case "scheduled":
        return "info";
      case "expired":
        return "light";
      case "in_progress":
        return "warning";
      case "completed":
        return "success";
      case "cancelled":
        return "error";
      case "no_show":
        return "warning";
      default:
        return "light";
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="flex max-h-[min(90vh,52rem)] w-full max-w-xl flex-col overflow-hidden p-0"
    >
      <header className="shrink-0 border-b border-gray-100 px-6 pb-4 pt-6 dark:border-gray-800">
        <h3 className="pe-10 text-lg font-semibold text-gray-800 dark:text-white">
          {t("appointments.detailTitle", "Appointment Details")}
        </h3>
      </header>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <ToothSpinner size={32} />
          </div>
        )}

        {error && (
          <ErrorState
            message={error}
            onRetry={() => appointmentId && appointmentsApi.getAppointment(appointmentId)}
          />
        )}

        {appointment && !isLoading && (
          <div className="space-y-6">
          {/* Main Card Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
            <div>
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">
                {t("appointments.patient", "Patient")}
              </span>
              <h2 className="text-xl font-bold">
                <Link
                  href={patientProfileHref}
                  className="text-brand-600 hover:text-brand-700 hover:underline dark:text-brand-400 dark:hover:text-brand-300 transition-colors"
                >
                  {appointment.patient?.name || appointment.patient_id}
                </Link>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge color={getStatusBadgeColor(appointment.status)}>
                {getLabel("appointmentStatus", appointment.status)}
              </Badge>
              {whatsappOn && appointment.whatsapp?.map((message) => (
                <span
                  key={message.id}
                  className="inline-flex items-center gap-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-200"
                >
                  {t("appointments.whatsappLabel", "WhatsApp")}: {whatsappStatusText(t, message.status, message.skip_reason)}
                  {message.status === "failed" ? (
                    <button
                      type="button"
                      disabled={resendingId === message.id}
                      className="font-semibold text-brand-600 disabled:opacity-50 dark:text-brand-400"
                      onClick={() => void resendWhatsapp(message.id)}
                    >
                      {t("appointments.whatsappResend", "Resend")}
                    </button>
                  ) : null}
                </span>
              ))}

              <PatientArrivedButton
                appointment={appointment}
                size="md"
                onSuccess={reloadAppointment}
              />

              <ChangeDoctorButton
                appointment={appointment}
                size="md"
                onSuccess={reloadAppointment}
              />

              {onChangeStatus && (
                <button
                  onClick={() => {
                    onClose();
                    onChangeStatus(appointment);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-brand-600 bg-brand-50 rounded-lg hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-400 transition-colors"
                >
                  {t("appointments.changeStatus", "Change Status")}
                </button>
              )}

              {onEdit && canEditAppointment(appointment) && (
                <button
                  onClick={() => {
                    onClose();
                    onEdit(appointment);
                  }}
                  className="p-2 text-brand-600 bg-brand-50 rounded-lg hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-400 transition-colors"
                  title={t("common.edit", "Edit")}
                  aria-label={t("common.edit", "Edit")}
                >
                  <PencilIcon className="w-5 h-5 fill-current" />
                </button>
              )}
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <div className="flex items-center gap-2 text-gray-500 mb-1">
                <CalenderIcon className="w-6 h-6 fill-current text-brand-500 dark:text-brand-400" />
                <span className="text-xs font-medium uppercase">
                  {t("appointments.scheduledAt", "Scheduled Date & Time")}
                </span>
              </div>
              <span className="text-sm font-semibold text-gray-900 dark:text-white">
                {formatDateTime(appointment.scheduled_at)}
              </span>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <div className="flex items-center gap-2 text-gray-500 mb-1">
                <TimeIcon className="w-5 h-5 fill-current text-brand-500 dark:text-brand-400" />
                <span className="text-xs font-medium uppercase">
                  {t("appointments.duration", "Duration")}
                </span>
              </div>
              <span className="text-sm font-semibold text-gray-900 dark:text-white">
                {appointment.duration_minutes} {t("common.mins", "mins")}
              </span>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 sm:col-span-2 lg:col-span-1">
              <div className="flex items-center gap-2 text-gray-500 mb-1">
                <TaskIcon className="w-6 h-6 fill-current text-brand-500 dark:text-brand-400" />
                <span className="text-xs font-medium uppercase">
                  {t("appointments.visitService", "Service")}
                </span>
              </div>
              <span className="text-sm font-semibold text-gray-900 dark:text-white">
                {formatAppointmentServiceLine(appointment, locale, formatCurrency) ||
                  (appointment.appointment_type
                    ? getLabel("appointmentType", appointment.appointment_type)
                    : t("bookingRequests.visitTypeLater", "Visit type is chosen when confirming"))}
              </span>
            </div>
          </div>

          <AppointmentVisitPayment
            appointment={appointment}
            onUpdated={reloadAppointment}
            onOpenInvoice={setInvoiceModalId}
          />

          {/* Doctor Info */}
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-2 text-gray-500 mb-1">
              <UserIcon className="w-5 h-5 fill-current text-brand-500 dark:text-brand-400" />
              <span className="text-xs font-medium uppercase">
                {t("appointments.assignedDoctor", "Assigned Doctor")}
              </span>
            </div>
            <span className="text-sm font-semibold text-gray-900 dark:text-white">
              {appointment.doctor?.name || appointment.doctor_id}
            </span>
          </div>

          {linkedTreatments.length > 0 && (
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">
                {t("appointments.linkedTreatments", "Treatments for this appointment")}
              </h4>
              <ul className="space-y-2">
                {linkedTreatments.map((treatment) => {
                  const template = treatment.template;
                  const name = template
                    ? pickLocalizedTreatmentName(template, locale)
                    : t("appointments.linkedTreatment", "Patient treatment");
                  const teeth = (treatment.tooth_numbers || [])
                    .map((n) => formatChartToothLabel(n))
                    .join(", ");
                  const status = treatment.clinical_status || treatment.status;

                  return (
                    <li
                      key={treatment.id}
                      className="rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-900/60"
                    >
                      <div className="font-medium text-gray-900 dark:text-white">{name}</div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400">
                        {teeth && <span>{teeth}</span>}
                        {status && (
                          <span className="capitalize">{String(status).replaceAll("_", " ")}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Notes */}
          {appointment.notes && (
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1 flex items-center gap-1.5">
                <TaskIcon className="w-6 h-6 fill-current text-brand-500 dark:text-brand-400" />
                <span>{t("appointments.notes", "Appointment Notes")}</span>
              </h4>
              <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">
                {appointment.notes}
              </p>
            </div>
          )}
          </div>
        )}
      </div>

      <footer
        className={`flex shrink-0 items-center border-t border-gray-100 px-6 py-4 dark:border-gray-800 ${
          appointment?.status === "scheduled" && onDelete ? "justify-between" : "justify-end"
        }`}
      >
        {appointment?.status === "scheduled" && onDelete && (
          <RoleGate permission="appointment:delete">
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete(appointment);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-rose-600 bg-rose-50 rounded-lg hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/60 transition-colors"
            >
              <TrashBinIcon className="w-4 h-4 fill-current" />
              {t("appointments.deleteTitle", "Delete Appointment")}
            </button>
          </RoleGate>
        )}
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
        >
          {t("common.close", "Close")}
        </button>
      </footer>

      <InvoiceDetailModal
        nested
        isOpen={!!invoiceModalId}
        onClose={() => setInvoiceModalId(null)}
        invoiceId={invoiceModalId}
        onChanged={reloadAppointment}
      />
    </Modal>
  );
};
