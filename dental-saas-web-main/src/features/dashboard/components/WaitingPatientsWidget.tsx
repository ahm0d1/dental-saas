"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/common/ErrorState";
import ToothSpinner from "@/components/common/ToothSpinner";
import { appointmentsApi } from "@/features/appointments/api/appointmentsApi";
import {
  buildWaitingPatientsQueryFilters,
  fetchWaitingPatientsCheckedIn,
  fetchWaitingPatientsInVisit,
  invalidateWaitingPatientsQueries,
} from "@/features/dashboard/utils/waitingPatientsQuery";
import { useAuth, useLocale, useToast } from "@/hooks";
import {
  PatientCheckedInEvent,
  PatientReassignedEvent,
  useDoctorQueueRealtime,
} from "@/hooks/useDoctorQueueRealtime";
import { ApiError, apiEvents } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { Appointment } from "@/types";
import { GroupIcon, TimeIcon } from "@/icons";

export type WaitingQueuePatient = {
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  checked_in_at: string;
};

export type InVisitPatient = {
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  started_at: string | null;
};

function appointmentToQueueItem(appointment: Appointment): WaitingQueuePatient {
  return {
    appointment_id: appointment.id,
    patient_id: appointment.patient_id,
    patient_name: appointment.patient?.name ?? "",
    checked_in_at: appointment.checked_in_at ?? "",
  };
}

function appointmentToInVisitItem(appointment: Appointment): InVisitPatient {
  return {
    appointment_id: appointment.id,
    patient_id: appointment.patient_id,
    patient_name: appointment.patient?.name ?? "",
    started_at: appointment.started_at ?? null,
  };
}

function mergeQueueItems(items: WaitingQueuePatient[]): WaitingQueuePatient[] {
  const byAppointment = new Map<string, WaitingQueuePatient>();
  for (const item of items) {
    byAppointment.set(item.appointment_id, item);
  }
  return Array.from(byAppointment.values()).sort((a, b) =>
    a.checked_in_at.localeCompare(b.checked_in_at),
  );
}

function mergeInVisitItems(items: InVisitPatient[]): InVisitPatient[] {
  const byAppointment = new Map<string, InVisitPatient>();
  for (const item of items) {
    byAppointment.set(item.appointment_id, item);
  }
  return Array.from(byAppointment.values()).sort((a, b) =>
    (a.started_at ?? "").localeCompare(b.started_at ?? ""),
  );
}

function waitingMinutes(checkedInAt: string, now: Date): number {
  if (!checkedInAt) return 0;
  const parsed = new Date(checkedInAt);
  if (Number.isNaN(parsed.getTime())) return 0;
  const ms = now.getTime() - parsed.getTime();
  return Math.max(0, Math.floor(ms / 60_000));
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

export const WaitingPatientsWidget: React.FC = () => {
  const { user, token } = useAuth();
  const { t } = useLocale();
  const { toast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [now, setNow] = useState(() => new Date());
  const [startingId, setStartingId] = useState<string | null>(null);

  const tenantId = user?.tenant?.id;
  const doctorId = user?.id;
  const isDoctor = user?.role === "doctor";

  const [isTabVisible, setIsTabVisible] = useState(true);

  const queueFilters = useMemo(
    () => (doctorId ? buildWaitingPatientsQueryFilters(doctorId) : null),
    [doctorId],
  );
  const checkedInFilters = queueFilters?.checkedInFilters;
  const inVisitFilters = queueFilters?.inVisitFilters;

  const waitingQuery = useQuery({
    queryKey:
      doctorId && checkedInFilters
        ? queryKeys.waitingPatients.checkedInList(doctorId, checkedInFilters)
        : ["waiting-patients", "disabled"],
    queryFn: () => fetchWaitingPatientsCheckedIn(doctorId!),
    enabled: isDoctor && !!doctorId && !!checkedInFilters,
  });

  const inVisitQuery = useQuery({
    queryKey:
      doctorId && inVisitFilters
        ? queryKeys.waitingPatients.inVisitList(doctorId, inVisitFilters)
        : ["waiting-patients", "in-visit", "disabled"],
    queryFn: () => fetchWaitingPatientsInVisit(doctorId!),
    enabled: isDoctor && !!doctorId && !!inVisitFilters,
  });

  const patients = useMemo(
    () => mergeQueueItems((waitingQuery.data?.items ?? []).map(appointmentToQueueItem)),
    [waitingQuery.data],
  );

  const inVisit = useMemo(
    () => mergeInVisitItems((inVisitQuery.data?.items ?? []).map(appointmentToInVisitItem)),
    [inVisitQuery.data],
  );

  const isLoading = waitingQuery.isLoading || inVisitQuery.isLoading;
  const error =
    waitingQuery.error instanceof ApiError
      ? { message: waitingQuery.error.message, statusCode: waitingQuery.error.status }
      : waitingQuery.error instanceof Error
        ? { message: waitingQuery.error.message }
        : inVisitQuery.error instanceof ApiError
          ? { message: inVisitQuery.error.message, statusCode: inVisitQuery.error.status }
          : null;

  const refreshQueue = useCallback(async () => {
    if (!doctorId) return;
    await invalidateWaitingPatientsQueries(queryClient, doctorId);
  }, [doctorId, queryClient]);

  useEffect(() => {
    return apiEvents.onAppointmentsRefresh(() => {
      if (isDoctor) {
        void refreshQueue();
      }
    });
  }, [refreshQueue, isDoctor]);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(tick);
  }, []);

  const refreshDashboardOverview = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
  }, [queryClient]);

  const handleReassigned = useCallback(
    (_event: PatientReassignedEvent) => {
      void refreshQueue();
      refreshDashboardOverview();
    },
    [refreshQueue, refreshDashboardOverview],
  );

  const handleCheckedIn = useCallback(
    (_event: PatientCheckedInEvent) => {
      void refreshQueue();
      refreshDashboardOverview();
      toast.success(
        t("dashboard.waitingPatients.toastArrived", "{name} has arrived").replace(
          "{name}",
          _event.patient_name,
        ),
      );
    },
    [refreshQueue, refreshDashboardOverview, t, toast],
  );

  const { connectionState, subscriptionState } = useDoctorQueueRealtime(
    token,
    tenantId,
    isDoctor ? doctorId : null,
    handleCheckedIn,
    handleReassigned,
  );

  const isRealtimeHealthy =
    connectionState === "connected" && subscriptionState === "subscribed";

  useEffect(() => {
    if (!isDoctor) return;

    const onVisibilityChange = () => {
      const visible = document.visibilityState === "visible";
      setIsTabVisible(visible);
      if (visible) {
        void refreshQueue();
      }
    };

    const onWindowFocus = () => {
      if (document.visibilityState === "visible") {
        void refreshQueue();
      }
    };

    setIsTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onWindowFocus);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onWindowFocus);
    };
  }, [refreshQueue, isDoctor]);

  useEffect(() => {
    if (!isDoctor || !isTabVisible) return;

    const interval = setInterval(() => {
      void refreshQueue();
    }, 30_000);

    return () => clearInterval(interval);
  }, [refreshQueue, isDoctor, isTabVisible]);

  useEffect(() => {
    if (!isDoctor || isRealtimeHealthy) return;

    const interval = setInterval(() => {
      void refreshQueue();
    }, 10_000);

    return () => clearInterval(interval);
  }, [refreshQueue, isDoctor, isRealtimeHealthy]);

  useEffect(() => {
    if (isRealtimeHealthy && isDoctor) {
      void refreshQueue();
    }
  }, [isRealtimeHealthy, refreshQueue, isDoctor]);

  const handleStart = async (patient: WaitingQueuePatient) => {
    if (startingId) return;
    setStartingId(patient.appointment_id);
    try {
      await appointmentsApi.updateAppointmentStatus(patient.appointment_id, {
        status: "in_progress",
      });
      await refreshQueue();
      toast.success(t("appointments.visitStarted", "Visit started"));
      router.push(`/patients/${patient.patient_id}?appointment=${patient.appointment_id}`);
    } catch (err: unknown) {
      toast.error(statusErrorMessage(err, t));
      if (err instanceof ApiError && err.isValidation()) {
        void refreshQueue();
      }
    } finally {
      setStartingId(null);
    }
  };

  const connectionLabel = useMemo(() => {
    if (isRealtimeHealthy) {
      return t("dashboard.waitingPatients.live", "Live updates");
    }
    return t("dashboard.waitingPatients.polling", "Refreshing every 10s (offline)");
  }, [isRealtimeHealthy, t]);

  if (!isDoctor) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-surface shadow-theme-xs dark:border-gray-700 dark:bg-gray-800">
      <div className="flex flex-col justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-700 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-950/40 dark:text-brand-400">
            <GroupIcon className="h-6 w-6 fill-current" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-gray-900 dark:text-white">
              {t("dashboard.waitingPatients.title", "Waiting patients")}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{connectionLabel}</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${
            isRealtimeHealthy
              ? "text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-900/50"
              : "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-900/50"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${isRealtimeHealthy ? "bg-emerald-500" : "animate-pulse bg-amber-500 motion-reduce:animate-none"}`}
            aria-hidden
          />
          {patients.length}
        </span>
      </div>

      {isLoading ? (
        <div className="p-6 flex justify-center">
          <ToothSpinner size={28} />
        </div>
      ) : error ? (
        <div className="p-4">
          <ErrorState
            message={error.message}
            statusCode={error.statusCode}
            onRetry={() => {
              void refreshQueue();
            }}
          />
        </div>
      ) : patients.length === 0 ? (
        <div className="p-6 text-center text-sm text-gray-500 dark:text-gray-400">
          {t("dashboard.waitingPatients.empty", "No patients waiting right now.")}
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
          {patients.map((patient) => {
            const mins = waitingMinutes(patient.checked_in_at, now);
            const isStarting = startingId === patient.appointment_id;
            return (
              <li
                key={patient.appointment_id}
                className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                    {patient.patient_name || t("appointments.patient", "Patient")}
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                    <TimeIcon className="h-3.5 w-3.5 shrink-0 fill-current" />
                    {t("dashboard.waitingPatients.waitingTime", "Waiting {minutes} min").replace(
                      "{minutes}",
                      String(mins),
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleStart(patient)}
                  disabled={startingId !== null}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-600 disabled:opacity-60 motion-reduce:transition-none"
                >
                  {isStarting && <ToothSpinner size={16} color="#ffffff" />}
                  {t("dashboard.waitingPatients.start", "Start")}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {inVisit.length > 0 && (
        <div className="border-t border-gray-200 dark:border-gray-700">
          <div className="px-4 sm:px-5 py-3">
            <h4 className="text-xs font-semibold text-warning-800 dark:text-warning-300">
              {t("dashboard.waitingPatients.inVisit", "In visit")}
            </h4>
          </div>
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {inVisit.map((patient) => (
              <li
                key={patient.appointment_id}
                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4"
              >
                <p className="flex-1 min-w-0 text-sm font-semibold text-gray-900 dark:text-white truncate">
                  {patient.patient_name || t("appointments.patient", "Patient")}
                </p>
                <Link
                  href={`/patients/${patient.patient_id}?appointment=${patient.appointment_id}`}
                  className="inline-flex shrink-0 items-center justify-center rounded-xl border border-warning-200 bg-warning-50 px-4 py-2 text-sm font-semibold text-warning-800 transition-colors duration-150 hover:bg-warning-100 motion-reduce:transition-none dark:border-warning-900/50 dark:bg-warning-950/40 dark:text-warning-200 dark:hover:bg-warning-950/70"
                >
                  {t("dashboard.waitingPatients.continueVisit", "Continue")}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
