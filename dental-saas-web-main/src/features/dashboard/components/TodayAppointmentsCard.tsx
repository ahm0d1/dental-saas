"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";
import { useQuery } from "@tanstack/react-query";
import { useAuth, useEnumLabels, useLocale } from "@/hooks";
import { Appointment } from "@/types";
import { doctorsApi } from "@/features/doctors/api/doctorsApi";
import { queryKeys } from "@/lib/query/queryKeys";
import { CalenderIcon, MoreDotIcon, PlusIcon } from "@/icons";
import { CheckInDoctorPicker } from "@/features/appointments/components/CheckInDoctorPicker";
import { PatientArrivedButton } from "@/features/appointments/components/PatientArrivedButton";
import { canUserCheckInAppointment } from "@/features/appointments/utils/checkInDoctorUtils";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";
import { intlLocale } from "@/lib/i18n/formatters";

interface TodayAppointmentsCardProps {
  appointments: Appointment[];
  isLoading: boolean;
  onSelectAppointment?: (appt: Appointment) => void;
  onChangeStatus?: (appt: Appointment) => void;
  onAppointmentUpdated?: () => void;
  onScheduleSlot?: (params: { doctorId: string; hour: number; date: string }) => void;
}

type StatusStyle = {
  bg: string;
  text: string;
  timeText: string;
  badge: string;
  dot: string;
};

const QUIET_STATUS: StatusStyle = {
  bg: "bg-gray-50 border-gray-200 dark:bg-gray-700/50 dark:border-gray-600",
  text: "text-gray-700 dark:text-gray-200",
  timeText: "text-gray-500 dark:text-gray-400",
  badge: "bg-white text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700",
  dot: "bg-gray-400",
};

const STATUS_STYLES: Record<string, StatusStyle> = {
  scheduled: {
    bg: "bg-brand-50 border-brand-100 dark:bg-brand-950/50 dark:border-brand-800",
    text: "text-brand-800 dark:text-brand-100",
    timeText: "text-brand-700 dark:text-brand-300",
    badge: "bg-white text-brand-700 border-brand-100 dark:bg-gray-800 dark:text-brand-200 dark:border-brand-800",
    dot: "bg-brand-500",
  },
  pending_confirmation: {
    bg: "bg-brand-50 border-brand-100 dark:bg-brand-950/50 dark:border-brand-800",
    text: "text-brand-800 dark:text-brand-100",
    timeText: "text-brand-700 dark:text-brand-300",
    badge: "bg-white text-brand-700 border-brand-100 dark:bg-gray-800 dark:text-brand-200 dark:border-brand-800",
    dot: "bg-brand-400",
  },
  checked_in: {
    bg: "bg-blue-light-50 border-blue-light-200 dark:bg-blue-light-950/40 dark:border-blue-light-800",
    text: "text-blue-light-900 dark:text-blue-light-100",
    timeText: "text-blue-light-700 dark:text-blue-light-300",
    badge: "bg-white text-blue-light-800 border-blue-light-200 dark:bg-gray-800 dark:text-blue-light-200 dark:border-blue-light-800",
    dot: "bg-info-500",
  },
  in_progress: {
    bg: "bg-warning-50 border-warning-200 dark:bg-warning-950/40 dark:border-warning-800",
    text: "text-warning-900 dark:text-warning-100",
    timeText: "text-warning-700 dark:text-warning-300",
    badge: "bg-white text-warning-800 border-warning-200 dark:bg-gray-800 dark:text-warning-200 dark:border-warning-800",
    dot: "bg-warning-500",
  },
  completed: {
    bg: "bg-success-50 border-success-200 dark:bg-success-950/40 dark:border-success-800",
    text: "text-success-800 dark:text-success-100",
    timeText: "text-success-700 dark:text-success-300",
    badge: "bg-white text-success-800 border-success-200 dark:bg-gray-800 dark:text-success-200 dark:border-success-800",
    dot: "bg-success-500",
  },
  cancelled: QUIET_STATUS,
  no_show: QUIET_STATUS,
  expired: QUIET_STATUS,
};

const HOUR_HEIGHT = 184;

function styleForStatus(status: string): StatusStyle {
  return STATUS_STYLES[status] ?? STATUS_STYLES.scheduled;
}

function appointmentMinHeight(appt: Appointment): number {
  return appt.status === "scheduled" ? 92 : 56;
}

function doctorInitials(name: string): string {
  return (
    name
      .replace(/^(Dr\.|Drg\.|Doctor)\s*/i, "")
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "DR"
  );
}

function doctorDisplayName(name: string): string {
  return name.startsWith("Dr") ? name : `Dr. ${name}`;
}

function hasCustomNotes(appt: Appointment): boolean {
  return Boolean(
    appt.notes &&
      !/^(general|regular)\s+checkup$/i.test(appt.notes.trim()) &&
      appt.notes.trim() !== "",
  );
}

function AppointmentCardMenu({
  appointment,
  onSuccess,
}: {
  appointment: Appointment;
  onSuccess?: () => void;
}) {
  const { user } = useAuth();
  const { t } = useLocale();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const canChangeDoctor =
    appointment.status === "checked_in" && canUserCheckInAppointment(user, appointment);
  const placement = useAnchoredPopup({
    open,
    triggerRef,
    popupRef,
    onClose: () => setOpen(false),
    align: "end",
    width: 160,
    swallowOutsideClick: true,
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded p-0.5 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((current) => !current);
        }}
        aria-label={t("appointments.appointmentCardMenu", "Appointment actions")}
      >
        <MoreDotIcon className="h-3.5 w-3.5 fill-current" />
      </button>
      {open && placement && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popupRef}
              role="menu"
              data-anchored-popup=""
              style={anchoredPopupStyle(placement)}
              className="print:hidden min-w-[10rem] rounded-lg border border-gray-200 bg-white py-1 shadow-theme-sm dark:border-gray-700 dark:bg-gray-900"
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
              {canChangeDoctor && (
                <button
                  type="button"
                  role="menuitem"
                  className="w-full text-start px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 dark:text-gray-100 dark:hover:bg-gray-800"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                    setPickerOpen(true);
                  }}
                >
                  {t("appointments.changeDoctor", "Change doctor")}
                </button>
              )}
            </div>,
            document.body,
          )
        : null}
      <CheckInDoctorPicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        appointment={appointment}
        mode="reassign"
        anchorEl={triggerRef.current}
        onSuccess={onSuccess}
      />
    </>
  );
}

export const TodayAppointmentsCard: React.FC<TodayAppointmentsCardProps> = ({
  appointments,
  isLoading,
  onSelectAppointment,
  onAppointmentUpdated,
  onScheduleSlot,
}) => {
  const { user } = useAuth();
  const { t, locale, formatTime } = useLocale();
  const { getLabel } = useEnumLabels();
  const { computeVisibleHourRange, isClosedDay } = useClinicHours();
  const todayDate = useMemo(() => new Date(), []);
  const clinicClosedToday = isClosedDay(todayDate);

  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  const { data: clinicDoctors = [] } = useQuery({
    queryKey: queryKeys.doctors.list(),
    queryFn: () => doctorsApi.getDoctors(),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    setCurrentTime(new Date());
    const interval = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  const allDoctors = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();

    clinicDoctors.forEach((d) => {
      map.set(d.id, { id: d.id, name: d.name });
    });

    appointments.forEach((a) => {
      if (a.doctor?.id && a.doctor?.name) {
        map.set(a.doctor.id, { id: a.doctor.id, name: a.doctor.name });
      } else if (a.doctor_id) {
        map.set(a.doctor_id, { id: a.doctor_id, name: `Doctor #${a.doctor_id.slice(0, 6)}` });
      }
    });

    const list = Array.from(map.values());
    if (user?.role === "doctor") {
      const myDoc = list.filter((d) => d.id === user.id);
      if (myDoc.length > 0) return myDoc;
      return [{ id: user.id, name: user.name || "My Schedule" }];
    }

    if (list.length === 0) {
      return [{ id: "general", name: "General Practice" }];
    }

    return list;
  }, [clinicDoctors, appointments, user]);

  const formattedTodayDate = useMemo(() => {
    const d = new Date();
    const options: Intl.DateTimeFormatOptions = {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    };
    return d.toLocaleDateString(intlLocale(locale), options);
  }, [locale]);

  const todayDateParam = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }, []);

  const { startHour, endHour, hoursList } = useMemo(() => {
    const { startHour: minH, endHour: maxH } = computeVisibleHourRange([todayDate], appointments);
    const list: number[] = [];
    for (let h = minH; h <= maxH; h++) {
      list.push(h);
    }
    return { startHour: minH, endHour: maxH, hoursList: list };
  }, [appointments, computeVisibleHourRange, todayDate]);

  const formatHourLabel = (h: number) => {
    const hour12 = h % 12 || 12;
    const isPm = h >= 12 && h < 24;
    if (locale === "ar") return `${hour12} ${isPm ? "م" : "ص"}`;
    return `${hour12}${isPm ? "pm" : "am"}`;
  };

  const appointmentsByDoctor = useMemo(() => {
    const map: Record<string, Appointment[]> = {};
    allDoctors.forEach((d) => {
      map[d.id] = [];
    });

    appointments.forEach((a) => {
      const docId = a.doctor?.id || a.doctor_id || allDoctors[0]?.id;
      if (map[docId]) {
        map[docId].push(a);
      } else if (allDoctors.length > 0) {
        map[allDoctors[0].id]?.push(a);
      }
    });

    return map;
  }, [allDoctors, appointments]);

  const doctorApptLayouts = useMemo(() => {
    const map: Record<
      string,
      {
        appt: Appointment;
        topPx: number;
        heightPx: number;
        insetStart: string;
        width: string;
      }[]
    > = {};

    allDoctors.forEach((doc) => {
      const list = appointmentsByDoctor[doc.id] || [];
      if (list.length === 0) {
        map[doc.id] = [];
        return;
      }

      const items = list.map((appt) => {
        const d = new Date(appt.scheduled_at);
        const startDec = d.getHours() + d.getMinutes() / 60;
        const durationHours = Math.max(0.35, (appt.duration_minutes || 30) / 60);
        const endDec = startDec + durationHours;
        return { appt, startDec, endDec, durationHours };
      });

      items.sort((a, b) => a.startDec - b.startDec || b.durationHours - a.durationHours);

      const clusters: (typeof items)[] = [];
      let currentCluster: typeof items = [];
      let clusterEnd = -1;

      for (const item of items) {
        if (currentCluster.length === 0) {
          currentCluster.push(item);
          clusterEnd = item.endDec;
        } else if (item.startDec < clusterEnd - 0.001) {
          currentCluster.push(item);
          clusterEnd = Math.max(clusterEnd, item.endDec);
        } else {
          clusters.push(currentCluster);
          currentCluster = [item];
          clusterEnd = item.endDec;
        }
      }
      if (currentCluster.length > 0) {
        clusters.push(currentCluster);
      }

      const layouts: {
        appt: Appointment;
        topPx: number;
        heightPx: number;
        insetStart: string;
        width: string;
      }[] = [];

      for (const cluster of clusters) {
        if (cluster.length === 1) {
          const item = cluster[0];
          const topPx = (item.startDec - startHour) * HOUR_HEIGHT;
          const heightPx = Math.max(item.durationHours * HOUR_HEIGHT - 4, appointmentMinHeight(item.appt));
          layouts.push({
            appt: item.appt,
            topPx,
            heightPx,
            insetStart: "6px",
            width: "calc(100% - 12px)",
          });
          continue;
        }

        const colEndTimes: number[] = [];
        const itemCol = new Map<Appointment, number>();

        for (const item of cluster) {
          let assigned = -1;
          for (let c = 0; c < colEndTimes.length; c++) {
            if (colEndTimes[c] <= item.startDec + 0.001) {
              assigned = c;
              colEndTimes[c] = item.endDec;
              break;
            }
          }
          if (assigned === -1) {
            assigned = colEndTimes.length;
            colEndTimes.push(item.endDec);
          }
          itemCol.set(item.appt, assigned);
        }

        const totalCols = colEndTimes.length;
        const widthPercent = 100 / totalCols;

        for (const item of cluster) {
          const col = itemCol.get(item.appt) ?? 0;
          const topPx = (item.startDec - startHour) * HOUR_HEIGHT;
          const heightPx = Math.max(item.durationHours * HOUR_HEIGHT - 4, appointmentMinHeight(item.appt));
          layouts.push({
            appt: item.appt,
            topPx,
            heightPx,
            insetStart: `calc(${col * widthPercent}% + 4px)`,
            width: `calc(${widthPercent}% - 8px)`,
          });
        }
      }

      map[doc.id] = layouts;
    });

    return map;
  }, [allDoctors, appointmentsByDoctor, startHour]);

  const curDec = currentTime.getHours() + currentTime.getMinutes() / 60;
  const isCurTimeInRange = curDec >= startHour && curDec <= endHour + 1;
  const curTimeTopPx = (curDec - startHour) * HOUR_HEIGHT;
  const formattedLiveTime = formatTime(currentTime, {
    hour: "2-digit",
    minute: "2-digit",
  });

  const timezoneStr = useMemo(() => {
    const offsetMin = -currentTime.getTimezoneOffset();
    const sign = offsetMin >= 0 ? "+" : "-";
    const absMin = Math.abs(offsetMin);
    const hours = String(Math.floor(absMin / 60)).padStart(2, "0");
    const mins = String(absMin % 60).padStart(2, "0");
    return `GMT ${sign}${hours}:${mins}`;
  }, [currentTime]);

  const formatCardTime = (dateStr: string, durationMinutes: number) => {
    const start = new Date(dateStr);
    const end = new Date(start.getTime() + (durationMinutes || 30) * 60000);
    const timeOptions: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: true };
    const startStr = formatTime(start, timeOptions);
    const endStr = formatTime(end, timeOptions);
    return `${startStr} > ${endStr}`;
  };

  const renderFace = (appt: Appointment, showNotes: boolean, compact: boolean) => {
    const variant = styleForStatus(appt.status);
    const timeStr = formatCardTime(appt.scheduled_at, appt.duration_minutes || 30);
    const statusLabel = getLabel("appointmentStatus", appt.status);
    const notesVisible = showNotes && hasCustomNotes(appt);
    const arrived = (
      <PatientArrivedButton className="shrink-0" appointment={appt} onSuccess={onAppointmentUpdated} />
    );

    return (
      <div className="flex h-full min-w-0 flex-col justify-between gap-1">
        <div className="flex min-w-0 items-start justify-between gap-1.5">
          <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${variant.text}`}>
            {appt.patient?.name || t("appointments.patient", "Patient")}
          </span>
          <div className="flex shrink-0 items-center gap-0.5">
            <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${variant.timeText}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${variant.dot}`} aria-hidden />
              {statusLabel}
            </span>
            {appt.status === "checked_in" && canUserCheckInAppointment(user, appt) && (
              <AppointmentCardMenu appointment={appt} onSuccess={onAppointmentUpdated} />
            )}
          </div>
        </div>

        {compact ? (
          <>
            <div className={`text-[11px] font-medium leading-4 tracking-tight ${variant.timeText}`}>{timeStr}</div>
            {notesVisible ? (
              <span className={`max-w-full truncate rounded-md border px-2 py-0.5 text-[10px] font-medium ${variant.badge}`}>
                {appt.notes}
              </span>
            ) : null}
            <div className="mt-auto max-w-full">{arrived}</div>
          </>
        ) : (
          <>
            <div className={`text-[11px] font-medium tracking-tight ${variant.timeText}`}>{timeStr}</div>
            {notesVisible || appt.status === "scheduled" ? (
              <div className="mt-auto flex min-h-0 items-center justify-between gap-1 pt-0.5">
                {notesVisible ? (
                  <span
                    className={`max-w-[160px] truncate rounded-lg border px-2 py-0.5 text-[10px] font-medium ${variant.badge}`}
                  >
                    {appt.notes}
                  </span>
                ) : (
                  <span className="flex-1" />
                )}
                {arrived}
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="w-full min-w-0 max-w-full select-none overflow-hidden rounded-md border border-gray-200 bg-surface shadow-theme-xs dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            <CalenderIcon className="h-6 w-6 fill-current" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-semibold tabular-nums tracking-tight text-gray-900 dark:text-white">
              {appointments.length}
            </span>
            <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
              {t("dashboard.totalAppointments", "total appointments")}
            </span>
          </div>
        </div>
        <div className="shrink-0 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200">
          {formattedTodayDate}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3 p-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />
          ))}
        </div>
      ) : (
        <>
          {clinicClosedToday && (
            <div className="border-b border-warning-200 bg-warning-50 px-4 py-2.5 text-center text-sm font-medium text-warning-900 dark:border-warning-900/50 dark:bg-warning-950/40 dark:text-warning-100">
              {t("dashboard.clinicClosedToday", "Clinic closed today")}
            </div>
          )}

          <div className="relative flex w-full max-w-full flex-col overflow-x-hidden">
            <div className="sticky top-0 z-20 flex w-full min-w-0 border-b border-gray-200 bg-gray-50/80 dark:border-gray-700 dark:bg-gray-900/40">
              <div className="flex w-20 shrink-0 items-center justify-center border-e border-gray-200 p-3 dark:border-gray-700 sm:w-24">
                <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">{timezoneStr}</span>
              </div>
              <div
                className="grid min-w-0 flex-1"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(allDoctors.length, 1)}, minmax(0, 1fr))`,
                }}
              >
                {allDoctors.map((doc) => {
                  const docApptsCount = appointmentsByDoctor[doc.id]?.length || 0;
                  return (
                    <div
                      key={doc.id}
                      className="flex min-w-0 items-center gap-2.5 border-e border-gray-200 p-3 px-3 last:border-e-0 dark:border-gray-700"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">
                        {doctorInitials(doc.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                          {doctorDisplayName(doc.name)}
                        </div>
                        <div className="truncate text-[11px] text-gray-500 dark:text-gray-400">
                          {t("dashboard.todaysAppointment", "Today's appointment")}:{" "}
                          <span className="font-medium text-gray-700 dark:text-gray-300">
                            {docApptsCount} {t("dashboard.patientUnit", "patient(s)")}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative flex w-full min-w-0">
              <div className="relative w-20 shrink-0 border-e border-gray-200 bg-surface dark:border-gray-700 dark:bg-gray-800 sm:w-24">
                {hoursList.map((hour) => (
                  <div
                    key={hour}
                    style={{ height: `${HOUR_HEIGHT}px` }}
                    className="relative border-b border-gray-100 px-2 text-end dark:border-gray-700/80"
                  >
                    <span className="block pt-1.5 text-xs font-medium text-gray-400 dark:text-gray-500">
                      {formatHourLabel(hour)}
                    </span>
                  </div>
                ))}
                {isCurTimeInRange && (
                  <div
                    style={{ top: `${curTimeTopPx}px` }}
                    className="pointer-events-none absolute inset-x-1 z-30 -translate-y-1/2 text-end"
                  >
                    <span className="bg-surface px-0.5 text-[10px] font-semibold text-rose-600 dark:bg-gray-800 dark:text-rose-400">
                      {formattedLiveTime}
                    </span>
                  </div>
                )}
              </div>

              <div
                className="relative grid min-w-0 flex-1 bg-surface dark:bg-gray-800"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(allDoctors.length, 1)}, minmax(0, 1fr))`,
                }}
              >
                <div className="pointer-events-none absolute inset-0 z-0 flex flex-col">
                  {hoursList.map((hour) => (
                    <div
                      key={hour}
                      style={{ height: `${HOUR_HEIGHT}px` }}
                      className="relative w-full border-b border-gray-100 dark:border-gray-700/80"
                    >
                      <div className="absolute inset-x-0 top-1/4 border-t border-gray-100/80 dark:border-gray-700/40" />
                      <div className="absolute inset-x-0 top-1/2 border-t border-gray-100 dark:border-gray-700/60" />
                      <div className="absolute inset-x-0 top-3/4 border-t border-gray-100/80 dark:border-gray-700/40" />
                    </div>
                  ))}
                </div>

                {isCurTimeInRange && (
                  <div
                    style={{ top: `${curTimeTopPx}px` }}
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                  >
                    <span className="-ms-1 h-1.5 w-1.5 rounded-full bg-rose-500" />
                    <span className="h-px flex-1 bg-rose-500" />
                  </div>
                )}

                {allDoctors.map((doc) => {
                  const layouts = doctorApptLayouts[doc.id] || [];
                  return (
                    <div
                      key={doc.id}
                      className="relative min-h-full min-w-0 overflow-hidden border-e border-gray-200/80 last:border-e-0 dark:border-gray-700"
                    >
                      {hoursList.map((hour) => (
                        <div
                          key={hour}
                          style={{ height: `${HOUR_HEIGHT}px` }}
                          className="group/slot relative w-full transition-colors duration-150 hover:bg-brand-50/40 motion-reduce:transition-none dark:hover:bg-brand-950/20"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onScheduleSlot?.({
                                doctorId: doc.id,
                                hour,
                                date: todayDateParam,
                              })
                            }
                            className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover/slot:opacity-100 motion-reduce:transition-none"
                            title={t("appointments.createButton", "Schedule Appointment")}
                          >
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-500 text-white shadow-theme-xs transition-transform duration-150 hover:scale-[1.04] motion-reduce:transition-none motion-reduce:hover:scale-100">
                              <PlusIcon className="h-4 w-4 fill-current" />
                            </div>
                          </button>
                        </div>
                      ))}

                      {layouts.map((layout) => {
                        const variant = styleForStatus(layout.appt.status);
                        return (
                          <div
                            key={layout.appt.id}
                            style={{
                              top: `${Math.max(layout.topPx + 3, 3)}px`,
                              height: `${layout.heightPx}px`,
                              insetInlineStart: layout.insetStart,
                              width: layout.width,
                            }}
                            onClick={() => onSelectAppointment?.(layout.appt)}
                            className={`absolute z-10 flex cursor-pointer flex-col overflow-hidden rounded-md border px-2 py-1.5 shadow-theme-xs transition-shadow duration-150 hover:shadow-theme-sm motion-reduce:transition-none ${variant.bg}`}
                          >
                            {renderFace(layout.appt, layout.heightPx >= 110, true)}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
