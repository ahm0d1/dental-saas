"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { appointmentsApi } from "@/features/appointments/api/appointmentsApi";
import { useAuth, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Appointment } from "@/types";
import { AlertIcon } from "@/icons";

interface VisitActionBarProps {
  appointmentId: string | null;
}

function statusErrorMessage(err: unknown, t: (key: string, fallback: string) => string): string {
  if (err instanceof ApiError) {
    if (err.isForbidden()) {
      return t("appointments.statusNotAllowed", "You are not allowed to change this appointment status.");
    }
    if (err.isValidation()) {
      return err.getFieldError("status")
        || err.getDisplayMessage()
        || t("appointments.statusUpdateFailed", "Could not update appointment status.");
    }
    return err.getDisplayMessage();
  }
  return t("appointments.statusUpdateFailed", "Could not update appointment status.");
}

export const VisitActionBar: React.FC<VisitActionBarProps> = ({ appointmentId }) => {
  const { user } = useAuth();
  const { t, formatTime } = useLocale();
  const { toast } = useToast();
  const router = useRouter();

  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const fetchAppointment = useCallback(async () => {
    if (!appointmentId) {
      setAppointment(null);
      return;
    }

    setIsLoading(true);
    try {
      const data = await appointmentsApi.getAppointment(appointmentId);
      setAppointment(data);
    } catch {
      setAppointment(null);
    } finally {
      setIsLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    void fetchAppointment();
  }, [fetchAppointment]);

  const canAct =
    !!user &&
    !!appointment &&
    (user.role === "owner" || user.id === appointment.doctor_id);

  const showStart = canAct && appointment?.status === "checked_in";
  const showFinish = canAct && appointment?.status === "in_progress";

  const handleStart = async () => {
    if (!appointment || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const updated = await appointmentsApi.updateAppointmentStatus(appointment.id, {
        status: "in_progress",
      });
      setAppointment(updated);
      toast.success(t("appointments.visitStarted", "Visit started"));
    } catch (err: unknown) {
      toast.error(statusErrorMessage(err, t));
      if (err instanceof ApiError && err.isValidation()) {
        await fetchAppointment();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinish = async () => {
    if (!appointment || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await appointmentsApi.updateAppointmentStatus(appointment.id, {
        status: "completed",
      });
      setIsConfirmOpen(false);
      toast.success(t("appointments.visitCompleted", "Visit completed"));
      router.push("/");
    } catch (err: unknown) {
      toast.error(statusErrorMessage(err, t));
      if (err instanceof ApiError && err.isValidation()) {
        await fetchAppointment();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!appointmentId || (!isLoading && !showStart && !showFinish)) {
    return null;
  }

  if (isLoading && !appointment) {
    return null;
  }

  if (!appointment || (!showStart && !showFinish)) {
    return null;
  }

  return (
    <>
      <div className="sticky top-0 z-20 -mx-1 px-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/95 px-4 py-3 shadow-sm backdrop-blur-sm dark:border-brand-900/60 dark:bg-brand-950/80">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
              {appointment.patient?.name || t("appointments.patient", "Patient")}
            </p>
            {appointment.started_at ? (
              <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">
                {t("appointments.visitStartedAt", "Visit started at {time}").replace(
                  "{time}",
                  formatTime(appointment.started_at),
                )}
              </p>
            ) : null}
          </div>

          {showStart ? (
            <button
              type="button"
              onClick={() => void handleStart()}
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-60 transition-colors shrink-0"
            >
              {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
              {t("appointments.startVisit", "Start visit")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsConfirmOpen(true)}
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-60 transition-colors shrink-0"
            >
              {t("appointments.finishVisit", "Finish visit")}
            </button>
          )}
        </div>
      </div>

      <Modal isOpen={isConfirmOpen} onClose={() => !isSubmitting && setIsConfirmOpen(false)} className="max-w-md p-6">
        <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400 mb-3">
          <AlertIcon className="w-6 h-6 fill-current" />
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("appointments.finishVisitConfirmTitle", "Finish this visit?")}
          </h3>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          {t("appointments.finishVisitConfirmText", "This will mark the appointment as completed.")}
        </p>
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
          <button
            type="button"
            onClick={() => setIsConfirmOpen(false)}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="button"
            onClick={() => void handleFinish()}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            <span>{t("appointments.finishVisit", "Finish visit")}</span>
          </button>
        </div>
      </Modal>
    </>
  );
};
