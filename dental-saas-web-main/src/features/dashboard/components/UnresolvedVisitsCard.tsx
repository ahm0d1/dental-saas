"use client";

import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/common/ErrorState";
import ToothSpinner from "@/components/common/ToothSpinner";
import {
  appointmentsApi,
  UnresolvedAppointment,
} from "@/features/appointments/api/appointmentsApi";
import { useEnumLabels, useLocale, useToast } from "@/hooks";
import { ApiError, apiEvents } from "@/lib/api";
import { formatDateTime } from "@/lib/i18n/formatters";
import { queryKeys } from "@/lib/query/queryKeys";
import { AppointmentStatus } from "@/types";
import { AlertIcon } from "@/icons";
import { showWaitlistRequeuePrompt } from "@/features/waitlist/store/requeuePrompt";

type ResolveAction = Extract<AppointmentStatus, "completed" | "cancelled" | "no_show">;

function resolveActionsFor(status: AppointmentStatus): ResolveAction[] {
  if (status === "checked_in") {
    return ["completed", "cancelled", "no_show"];
  }
  if (status === "in_progress") {
    return ["completed"];
  }
  return [];
}

async function invalidateAfterResolve(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.unresolvedVisits.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.doctorAvailability.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.waitingPatients.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
  ]);
  apiEvents.triggerAppointmentsRefresh();
}

export const UnresolvedVisitsCard: React.FC = () => {
  const { t, locale, isRTL } = useLocale();
  const { toast } = useToast();
  const { getLabel } = useEnumLabels();
  const queryClient = useQueryClient();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState<ResolveAction | null>(null);

  const listFilters = useMemo(() => ({ per_page: 50 }), []);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: queryKeys.unresolvedVisits.list(listFilters),
    queryFn: () => appointmentsApi.getUnresolvedAppointments(listFilters),
    staleTime: 15_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });

  const items = data?.items ?? [];

  if (!isLoading && !isError && items.length === 0) {
    return null;
  }

  const handleResolve = async (appointment: UnresolvedAppointment, status: ResolveAction) => {
    if (updatingId) return;
    setUpdatingId(appointment.id);
    setUpdatingStatus(status);
    try {
      const updated = await appointmentsApi.updateAppointmentStatus(appointment.id, { status });
      toast.success(t("dashboard.unresolvedVisits.resolveSuccess", "Visit updated"));
      showWaitlistRequeuePrompt(updated?.requeued_waitlist_entry);
      await invalidateAfterResolve(queryClient);
    } catch (err: unknown) {
      const message =
        err instanceof ApiError
          ? err.getDisplayMessage()
          : t("dashboard.unresolvedVisits.resolveError", "Could not update this visit.");
      toast.error(message);
    } finally {
      setUpdatingId(null);
      setUpdatingStatus(null);
    }
  };

  return (
    <div className="overflow-hidden rounded-md border border-gray-200 border-s-[3px] border-s-warning-500 bg-surface shadow-theme-xs dark:border-gray-700 dark:bg-gray-800 dark:!border-s-warning-500">
      <div className="flex flex-col justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-700 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300">
            <AlertIcon className="h-6 w-6 fill-current" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {t("dashboard.unresolvedVisits.title", "Unresolved visits")}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t(
                "dashboard.unresolvedVisits.subtitle",
                "Visits still checked in or in progress from earlier days.",
              )}
            </p>
          </div>
        </div>
        {!isLoading && items.length > 0 && (
          <span className="inline-flex items-center rounded-lg border border-warning-200 bg-warning-50 px-2 py-0.5 text-xs font-medium text-warning-800 dark:border-warning-800 dark:bg-warning-950/40 dark:text-warning-200">
            {items.length}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="p-6 flex justify-center">
          <ToothSpinner size={28} />
        </div>
      ) : isError ? (
        <div className="p-4">
          <ErrorState
            message={
              error instanceof ApiError
                ? error.message
                : t("dashboard.unresolvedVisits.loadError", "Failed to load unresolved visits")
            }
            statusCode={error instanceof ApiError ? error.status : undefined}
            onRetry={() => void refetch()}
          />
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
          {items.map((appointment) => {
            const actions = resolveActionsFor(appointment.status);
            const isUpdating = updatingId === appointment.id;
            return (
              <li
                key={appointment.id}
                className="flex flex-col gap-3 p-4"
              >
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      {t("dashboard.patient", "Patient")}
                    </p>
                    <p className="break-words font-semibold text-gray-900 dark:text-white">
                      {appointment.patient_name}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      {t("dashboard.doctor", "Doctor")}
                    </p>
                    <p className="break-words font-medium text-gray-800 dark:text-gray-100">
                      {appointment.doctor_name}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      {t("dashboard.time", "Time")}
                    </p>
                    <p className="font-medium text-gray-800 dark:text-gray-100" dir="ltr">
                      {formatDateTime(appointment.scheduled_at, locale)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      {t("dashboard.status", "Status")}
                    </p>
                    <p className="font-medium text-gray-800 dark:text-gray-100">
                      {getLabel("appointmentStatus", appointment.status)}
                    </p>
                  </div>
                </div>
                <div
                  className={`flex flex-wrap items-center gap-2 shrink-0 ${isRTL ? "lg:justify-start" : "lg:justify-end"}`}
                >
                  {actions.map((action) => {
                    const isThisAction = isUpdating && updatingStatus === action;
                    const label =
                      action === "completed"
                        ? t("dashboard.unresolvedVisits.actions.completed", "Completed")
                        : action === "cancelled"
                          ? t("dashboard.unresolvedVisits.actions.cancelled", "Cancelled")
                          : t("dashboard.unresolvedVisits.actions.no_show", "No-show");
                    return (
                      <button
                        key={action}
                        type="button"
                        disabled={isUpdating}
                        onClick={() => void handleResolve(appointment, action)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold transition-colors duration-150 hover:bg-gray-50 disabled:opacity-60 motion-reduce:transition-none dark:bg-gray-800 dark:hover:bg-gray-700 ${
                          action === "completed"
                            ? "border-warning-300 text-warning-800 dark:border-warning-700 dark:text-warning-200"
                            : "border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200"
                        }`}
                      >
                        {isThisAction && <ToothSpinner size={14} />}
                        {label}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
