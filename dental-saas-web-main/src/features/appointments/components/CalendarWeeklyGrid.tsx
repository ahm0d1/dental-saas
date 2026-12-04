"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Appointment, Doctor } from "@/types";
import { doctorsApi } from "@/features/doctors/api/doctorsApi";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";
import { getWeekDates, weekDayColumnIndex } from "@/lib/dateUtils";
import { useEnumLabels, useLocale } from "@/hooks";
import {
  formatDateTime as formatDateTimeWithLocale,
  formatTime,
  intlLocale,
  type Locale,
} from "@/lib/i18n/formatters";
import { formatAppointmentServiceLine } from "../utils/formatAppointmentServiceLine";
import { TimeIcon } from "@/icons";

/** An open booking time. The public calendar draws these with the same cards as appointments. */
export type CalendarOpening = {
  id: string;
  start: string;
  durationMinutes: number;
  doctorId: string;
  doctorName: string;
  /** False marks a time that is already taken. Those cards are not bookable. */
  bookable?: boolean;
};

interface CalendarWeeklyGridProps {
  currentDate: Date;
  appointments: Appointment[];
  searchQuery: string;
  selectedDoctorId: string;
  onSelectedDoctorIdChange: (doctorId: string) => void;
  onSelectAppointment: (appt: Appointment) => void;
  onEditAppointment?: (appt: Appointment) => void;
  onSlotClick?: (date: Date) => void;
  /**
   * When set, the grid shows these open times and does not load staff doctors or clinic hours.
   * Week keeps the 7-column grid on desktop. Day uses the single-day list at every width.
   */
  openings?: CalendarOpening[];
  onSelectOpening?: (opening: CalendarOpening) => void;
  calendarLayout?: "week" | "day";
  displayLocale?: "en" | "ar";
  labels?: {
    doctor?: string;
    allDoctors?: string;
    more?: string;
    booked?: string;
  };
}

/** Stable doctor color palette (shared by filter chips and card left bar) */
export const WEEKLY_DOCTOR_COLORS = [
  { bar: "#3b82f6", chip: "bg-blue-500" },
  { bar: "#f43f5e", chip: "bg-rose-500" },
  { bar: "#f59e0b", chip: "bg-amber-500" },
  { bar: "#10b981", chip: "bg-emerald-500" },
  { bar: "#a855f7", chip: "bg-purple-500" },
  { bar: "#06b6d4", chip: "bg-cyan-500" },
  { bar: "#6366f1", chip: "bg-indigo-500" },
] as const;

const MAX_VISIBLE_PER_CLUSTER = 2;
const HOUR_HEIGHT = 120;
const NARROW_CARD_WIDTH_PX = 92;

type TimedAppt = {
  appt: Appointment;
  startDec: number;
  endDec: number;
  durationHours: number;
};

type AppointmentRenderItem = {
  kind: "appointment";
  appt: Appointment;
  topPx: number;
  heightPx: number;
  insetStart: string;
  width: string;
};

type OverflowRenderItem = {
  kind: "overflow";
  clusterKey: string;
  appointments: Appointment[];
  count: number;
  topPx: number;
  heightPx: number;
  insetStart: string;
  width: string;
};

type DayRenderItem = AppointmentRenderItem | OverflowRenderItem;

function getApptDoctorId(appt: Appointment): string {
  return appt.doctor?.id || appt.doctor_id || "";
}

function personInitials(name: string, stripDoctorPrefix = false): string {
  let cleaned = name.trim();
  if (stripDoctorPrefix) {
    cleaned = cleaned.replace(/^(Dr\.|Drg\.|Doctor)\s*/i, "");
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function doctorInitials(name: string): string {
  return personInitials(name, true) || "DR";
}

function patientInitials(name: string): string {
  return personInitials(name, false) || "PT";
}

type OverflowPopoverState = {
  clusterKey: string;
  appointments: Appointment[];
  triggerEl: HTMLElement;
};

function computeOverflowPopoverPosition(rect: DOMRect): { top: number; left: number } {
  return {
    top: rect.bottom + 6,
    left:
      typeof window !== "undefined"
        ? Math.max(8, Math.min(rect.left, window.innerWidth - 328))
        : rect.left,
  };
}

/** "9:30 AM" / "9:30 ص" */
function formatStartTime(date: string | Date, locale: Locale): string {
  return formatTime(date, locale, { hour: "numeric", minute: "2-digit" });
}

function formatTimeRange(appt: Appointment, locale: Locale): string {
  const start = new Date(appt.scheduled_at);
  const end = new Date(start.getTime() + (appt.duration_minutes || 30) * 60000);
  return `${formatStartTime(start, locale)} - ${formatStartTime(end, locale)}`;
}

/** Hour row label: "9 AM" / "9 ص" */
function formatHourLabel(hour: number, locale: Locale): string {
  return formatTime(new Date(2000, 0, 1, hour), locale, { hour: "numeric" });
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

function pickDefaultSelectedDate(
  weekDays: { date: Date; isToday: boolean }[]
): Date {
  const todayInWeek = weekDays.find((day) => day.isToday);
  if (todayInWeek) return new Date(todayInWeek.date);
  return new Date(weekDays[0].date);
}

function dotColorForDayAppointments(
  appts: Appointment[],
  getDoctorColor: (doctorId: string) => (typeof WEEKLY_DOCTOR_COLORS)[number]
): string | null {
  if (appts.length === 0) return null;
  const doctorIds = new Set(appts.map(getApptDoctorId).filter(Boolean));
  if (doctorIds.size !== 1) return "#9ca3af";
  const onlyId = [...doctorIds][0];
  return getDoctorColor(onlyId).bar;
}

type WeekDayMeta = {
  date: Date;
  dayNum: number;
  dayName: string;
  dayNameNarrow: string;
  dayNameShort: string;
  isToday: boolean;
  isSunday: boolean;
};

function WeekStrip({
  weekDays,
  appointmentsByDay,
  selectedDate,
  onSelectDate,
  getDoctorColor,
}: {
  weekDays: WeekDayMeta[];
  appointmentsByDay: Record<number, Appointment[]>;
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  getDoctorColor: (doctorId: string) => (typeof WEEKLY_DOCTOR_COLORS)[number];
}) {
  return (
    <div className="grid grid-cols-7 gap-0.5 border-b border-gray-200 px-1 py-2 dark:border-gray-800">
      {weekDays.map((day, dayIndex) => {
        const isSelected = isSameCalendarDay(day.date, selectedDate);
        const sundayText = "text-rose-500 dark:text-rose-400";
        const dayNameClass = day.isSunday ? sundayText : "text-gray-500 dark:text-gray-400";
        const dayNumClass = day.isSunday
          ? sundayText
          : isSelected
            ? "text-brand-700 dark:text-brand-300"
            : "text-gray-800 dark:text-gray-200";
        const dotColor = dotColorForDayAppointments(appointmentsByDay[dayIndex] || [], getDoctorColor);

        return (
          <button
            key={day.dayName + day.dayNum}
            type="button"
            onClick={() => onSelectDate(new Date(day.date))}
            className={`flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 text-center transition-colors ${
              isSelected ? "bg-blue-50/40 dark:bg-blue-950/20" : "hover:bg-gray-50/80 dark:hover:bg-gray-800/40"
            }`}
          >
            <span className={`text-[11px] font-medium leading-tight ${dayNameClass}`}>{day.dayNameShort}</span>
            {day.isToday ? (
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-500 text-[11px] font-bold text-white shadow-xs">
                {day.dayNum}
              </span>
            ) : (
              <span className={`text-sm font-medium leading-tight ${dayNumClass}`}>{day.dayNum}</span>
            )}
            <span className="flex h-1.5 items-center justify-center" aria-hidden>
              {dotColor ? (
                <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} />
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function MobileAppointmentCard({
  appt,
  barColor,
  doctorName,
  onSelect,
  showPatient = true,
  locale,
}: {
  appt: Appointment;
  barColor: string;
  doctorName: string;
  onSelect: (appt: Appointment) => void;
  showPatient?: boolean;
  locale: Locale;
}) {
  const patientName = appt.patient?.name || "Patient";
  const timeLabel = formatTimeRange(appt, locale);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSelect(appt);
      }}
      className={`w-full min-w-0 rounded-md border border-s-4 px-2 py-1.5 text-start shadow-xs ${
        !showPatient && appt.notes === "booked"
          ? "cursor-default border-gray-200/90 bg-white dark:border-gray-700 dark:bg-gray-800"
          : !showPatient
            ? "cursor-pointer border-dashed border-brand-400 bg-brand-50/70 dark:border-brand-400 dark:bg-brand-950/30"
            : "border-gray-200/90 bg-white dark:border-gray-700 dark:bg-gray-800"
      }`}
      style={{ borderInlineStartColor: barColor }}
    >
      <span className="block min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100">
        {showPatient ? patientName : appt.notes === "booked" ? patientName : doctorName}
      </span>
      {showPatient ? (
        <span className="block min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs text-gray-600 dark:text-gray-300">
          {doctorName}
        </span>
      ) : null}
      <span className="block min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-gray-500 dark:text-gray-400">
        {timeLabel}
      </span>
    </button>
  );
}

function MobileDayView({
  hours,
  selectedDate,
  appointments,
  doctorsForFilter,
  getDoctorColor,
  onSelectAppointment,
  onSlotClick,
  bookSlotLabel,
  canBookHour,
  dayClosed,
  showPatient = true,
  locale,
}: {
  hours: number[];
  selectedDate: Date;
  appointments: Appointment[];
  doctorsForFilter: { id: string; name: string }[];
  getDoctorColor: (doctorId: string) => (typeof WEEKLY_DOCTOR_COLORS)[number];
  onSelectAppointment: (appt: Appointment) => void;
  onSlotClick?: (date: Date) => void;
  bookSlotLabel: string;
  canBookHour: (hour: number) => boolean;
  dayClosed: boolean;
  showPatient?: boolean;
  locale: Locale;
}) {
  const dayAppointments = useMemo(() => {
    return appointments
      .filter((appt) => appt.scheduled_at && isSameCalendarDay(new Date(appt.scheduled_at), selectedDate))
      .sort(
        (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
      );
  }, [appointments, selectedDate]);

  const appointmentsByStartHour = useMemo(() => {
    const map: Record<number, Appointment[]> = {};
    for (const hour of hours) map[hour] = [];
    dayAppointments.forEach((appt) => {
      const h = new Date(appt.scheduled_at).getHours();
      if (map[h]) map[h].push(appt);
    });
    return map;
  }, [dayAppointments, hours]);

  return (
    <div className="flex flex-col">
      {hours.map((hour) => {
        const hourAppts = appointmentsByStartHour[hour] || [];
        return (
          <div
            key={hour}
            className="flex min-h-[120px] border-b border-gray-100 dark:border-gray-800/80"
          >
            <div className="w-11 shrink-0 pe-1 ps-0.5 pt-2 text-end">
              <span className="text-xs font-semibold text-gray-400 dark:text-gray-500">
                {formatHourLabel(hour, locale)}
              </span>
            </div>
            <div
              className={`flex min-w-0 flex-1 flex-col gap-1.5 p-1.5 ${
                hourAppts.length === 0 && !dayClosed && canBookHour(hour)
                  ? "cursor-pointer"
                  : ""
              } ${dayClosed || !canBookHour(hour) ? "bg-gray-100/80 dark:bg-gray-800/40" : ""}`}
              onClick={() => {
                if (hourAppts.length > 0 || dayClosed || !canBookHour(hour)) return;
                const slotDate = new Date(selectedDate);
                slotDate.setHours(hour, 0, 0, 0);
                onSlotClick?.(slotDate);
              }}
              title={
                hourAppts.length === 0 && !dayClosed && canBookHour(hour) ? bookSlotLabel : undefined
              }
            >
              {hourAppts.map((appt) => {
                const doctorId = getApptDoctorId(appt);
                const color = getDoctorColor(doctorId);
                const docName =
                  appt.doctor?.name || doctorsForFilter.find((d) => d.id === doctorId)?.name || "—";
                return (
                  <MobileAppointmentCard
                    key={appt.id}
                    appt={appt}
                    barColor={color.bar}
                    doctorName={docName}
                    onSelect={onSelectAppointment}
                    showPatient={showPatient}
                    locale={locale}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function buildTimedItems(list: Appointment[]): TimedAppt[] {
  return list.map((appt) => {
    const d = new Date(appt.scheduled_at);
    const startDec = d.getHours() + d.getMinutes() / 60;
    const durationHours = Math.max(0.25, (appt.duration_minutes || 30) / 60);
    return { appt, startDec, endDec: startDec + durationHours, durationHours };
  });
}

function clusterTimedItems(items: TimedAppt[]): TimedAppt[][] {
  const sorted = [...items].sort((a, b) => a.startDec - b.startDec || b.durationHours - a.durationHours);
  const clusters: TimedAppt[][] = [];
  let current: TimedAppt[] = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    if (current.length === 0) {
      current.push(item);
      clusterEnd = item.endDec;
    } else if (item.startDec < clusterEnd - 0.001) {
      current.push(item);
      clusterEnd = Math.max(clusterEnd, item.endDec);
    } else {
      clusters.push(current);
      current = [item];
      clusterEnd = item.endDec;
    }
  }
  if (current.length > 0) clusters.push(current);
  return clusters;
}

function computeDayRenderItems(
  list: Appointment[],
  dayIndex: number,
  gridStartHour: number,
  hourHeight: number,
  expandSingleColumn: boolean
): DayRenderItem[] {
  if (list.length === 0) return [];

  const clusters = clusterTimedItems(buildTimedItems(list));
  const output: DayRenderItem[] = [];

  clusters.forEach((cluster, clusterIndex) => {
    const sorted = [...cluster].sort((a, b) => a.startDec - b.startDec);
    const visible = sorted.slice(0, MAX_VISIBLE_PER_CLUSTER);
    const overflow = sorted.slice(MAX_VISIBLE_PER_CLUSTER);
    const slotCount =
      expandSingleColumn && sorted.length === 1
        ? 1
        : visible.length + (overflow.length > 0 ? 1 : 0);
    const widthPercent = 100 / slotCount;

    visible.forEach((item, col) => {
      const topPx = (item.startDec - gridStartHour) * hourHeight;
      const heightPx = Math.max(item.durationHours * hourHeight - 6, 28);
      output.push({
        kind: "appointment",
        appt: item.appt,
        topPx,
        heightPx,
        insetStart: slotCount === 1 ? "6px" : `calc(${col * widthPercent}% + 4px)`,
        width: slotCount === 1 ? "calc(100% - 12px)" : `calc(${widthPercent}% - 8px)`,
      });
    });

    if (overflow.length > 0) {
      const anchor = overflow[0];
      const topPx = (anchor.startDec - gridStartHour) * hourHeight;
      const heightPx = Math.max(anchor.durationHours * hourHeight - 6, 28);
      const col = visible.length;
      output.push({
        kind: "overflow",
        clusterKey: `${dayIndex}-${clusterIndex}`,
        appointments: sorted.map((i) => i.appt),
        count: overflow.length,
        topPx,
        heightPx,
        insetStart: `calc(${col * widthPercent}% + 4px)`,
        width: `calc(${widthPercent}% - 8px)`,
      });
    }
  });

  return output;
}

function WeeklyAppointmentCard({
  appt,
  barColor,
  doctorDisplayName,
  doctorInitialsText,
  onSelect,
  tooltipLines,
  showPatient = true,
  locale,
}: {
  appt: Appointment;
  barColor: string;
  doctorDisplayName: string;
  doctorInitialsText: string;
  onSelect: (appt: Appointment) => void;
  tooltipLines: string[];
  showPatient?: boolean;
  locale: Locale;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setNarrow(entry.contentRect.width < NARROW_CARD_WIDTH_PX);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!tooltipPos) return;
    const sync = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) {
        setTooltipPos(null);
        return;
      }
      setTooltipPos({
        top: rect.bottom + 4,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 240)),
      });
    };
    window.addEventListener("scroll", sync, true);
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync, true);
      window.removeEventListener("resize", sync);
    };
  }, [tooltipPos]);

  const timeStr = formatStartTime(appt.scheduled_at, locale);
  const patientName = appt.patient?.name || "Patient";
  const patientInits = patientInitials(patientName);
  const doctorLabel = doctorDisplayName.trim() || doctorInitialsText;
  const taken = !showPatient && appt.notes === "booked";
  const openSlot = !showPatient && !taken;
  const label = showPatient
    ? narrow
      ? `${timeStr} · ${patientInits} / ${doctorInitialsText}`
      : `${timeStr} · ${patientName} / ${doctorLabel}`
    : taken
      ? `${timeStr} · ${appt.patient?.name || "Booked"}`
      : `${timeStr} · ${doctorLabel}`;

  const updateTooltipPosition = () => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setTooltipPos({
      top: rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 240)),
    });
  };

  return (
    <>
      <div
        ref={ref}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (taken) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(appt);
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (taken) return;
          onSelect(appt);
        }}
        onMouseEnter={updateTooltipPosition}
        onMouseLeave={() => setTooltipPos(null)}
        onFocus={updateTooltipPosition}
        onBlur={() => setTooltipPos(null)}
        className={`relative flex h-full min-h-[26px] items-center overflow-hidden rounded-md border shadow-xs ${
          openSlot
            ? "cursor-pointer border-dashed border-brand-400 bg-brand-50/70 hover:bg-brand-50 dark:border-brand-400 dark:bg-brand-950/30"
            : "border-gray-200/90 bg-white dark:border-gray-700 dark:bg-gray-800"
        } ${taken ? "cursor-default" : "cursor-pointer transition-shadow hover:shadow-md"}`}
        style={{ borderInlineStartWidth: 4, borderInlineStartColor: barColor }}
      >
        <span className="truncate px-1.5 py-0.5 text-[10px] font-medium text-gray-800 dark:text-gray-100 sm:text-[11px]">
          {label}
        </span>
      </div>

      {tooltipPos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            className="pointer-events-none fixed z-[10000] w-56 rounded-lg border border-gray-700 bg-gray-900 p-2.5 text-[11px] text-white shadow-xl"
            style={{ top: tooltipPos.top, left: tooltipPos.left }}
          >
            {tooltipLines.map((line, i) => (
              <div key={i} className="leading-relaxed text-gray-200">
                {line}
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}

export const CalendarWeeklyGrid: React.FC<CalendarWeeklyGridProps> = ({
  currentDate,
  appointments,
  searchQuery,
  selectedDoctorId,
  onSelectedDoctorIdChange,
  onSelectAppointment,
  onSlotClick,
  openings,
  onSelectOpening,
  calendarLayout = "week",
  displayLocale,
  labels,
}) => {
  const staffMode = openings === undefined;
  const { t, formatDateTime, formatCurrency, locale } = useLocale();
  const activeLocale = displayLocale ?? locale;
  const { getLabel } = useEnumLabels();
  const { computeVisibleHourRange, isHourRowBookable, isClosedDay } = useClinicHours({
    enabled: staffMode,
  });

  const [clinicDoctors, setClinicDoctors] = useState<Doctor[]>([]);
  const [overflowPopover, setOverflowPopover] = useState<OverflowPopoverState | null>(null);
  const [overflowPopoverPos, setOverflowPopoverPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const overflowPopoverRef = useRef<HTMLDivElement>(null);
  const [liveTime, setLiveTime] = useState<Date>(new Date());
  const [hoveredSlot, setHoveredSlot] = useState<{ dayIndex: number; hour: number } | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const weekStartKeyRef = useRef<number | null>(null);

  useEffect(() => {
    if (!staffMode) return;
    let mounted = true;
    doctorsApi
      .getDoctors()
      .then((docs) => {
        if (mounted && docs?.length) setClinicDoctors(docs);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [staffMode]);

  useEffect(() => {
    setLiveTime(new Date());
    const timer = setInterval(() => setLiveTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!overflowPopover) return;

    const syncPosition = () => {
      const rect = overflowPopover.triggerEl.getBoundingClientRect();
      setOverflowPopoverPos(computeOverflowPopoverPosition(rect));
    };

    syncPosition();
    window.addEventListener("scroll", syncPosition, true);
    window.addEventListener("resize", syncPosition);

    const close = (e: MouseEvent) => {
      const target = e.target as Node;
      if (overflowPopoverRef.current?.contains(target)) return;
      if (overflowPopover.triggerEl.contains(target)) return;
      setOverflowPopover(null);
    };
    document.addEventListener("mousedown", close);

    return () => {
      window.removeEventListener("scroll", syncPosition, true);
      window.removeEventListener("resize", syncPosition);
      document.removeEventListener("mousedown", close);
    };
  }, [overflowPopover]);

  const doctorsForFilter = useMemo(() => {
    const map = new Map<string, string>();
    clinicDoctors.forEach((d) => map.set(d.id, d.name));
    if (staffMode) {
      appointments.forEach((a) => {
        const id = getApptDoctorId(a);
        if (id && a.doctor?.name) map.set(id, a.doctor.name);
        else if (id) map.set(id, map.get(id) || `Doctor #${id.slice(0, 6)}`);
      });
    } else {
      (openings ?? []).forEach((opening) => {
        if (opening.doctorId) map.set(opening.doctorId, opening.doctorName);
      });
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clinicDoctors, appointments, openings, staffMode]);

  const doctorColorById = useMemo(() => {
    const colorMap = new Map<string, (typeof WEEKLY_DOCTOR_COLORS)[number]>();
    doctorsForFilter.forEach((d, idx) => {
      colorMap.set(d.id, WEEKLY_DOCTOR_COLORS[idx % WEEKLY_DOCTOR_COLORS.length]);
    });
    return colorMap;
  }, [doctorsForFilter]);

  const getDoctorColor = useCallback(
    (doctorId: string) => doctorColorById.get(doctorId) ?? WEEKLY_DOCTOR_COLORS[0],
    [doctorColorById]
  );

  const weekDays = useMemo(() => {
    const days: WeekDayMeta[] = [];
    const weekDates = getWeekDates(currentDate);
    const todayStr = new Date().toDateString();
    const narrowWeekday = new Intl.DateTimeFormat(intlLocale(activeLocale), { weekday: "narrow" });
    const shortWeekday = new Intl.DateTimeFormat(intlLocale(activeLocale), { weekday: "short" });

    for (const d of weekDates) {
      days.push({
        date: d,
        dayNum: d.getDate(),
        dayName: shortWeekday.format(d),
        dayNameNarrow: narrowWeekday.format(d),
        dayNameShort: shortWeekday.format(d),
        isToday: d.toDateString() === todayStr,
        isSunday: d.getDay() === 0,
      });
    }
    return days;
  }, [currentDate, activeLocale]);

  useEffect(() => {
    const weekStart = weekDays[0].date.getTime();
    if (weekStartKeyRef.current === null) {
      weekStartKeyRef.current = weekStart;
      setSelectedDate(pickDefaultSelectedDate(weekDays));
      return;
    }
    if (weekStartKeyRef.current === weekStart) return;
    weekStartKeyRef.current = weekStart;
    setSelectedDate((prev) => {
      if (weekDays.some((day) => isSameCalendarDay(day.date, prev))) return prev;
      const idx = weekDayColumnIndex(prev);
      return new Date(weekDays[idx].date);
    });
  }, [weekDays]);

  const openingAppointments = useMemo<Appointment[]>(() => {
    if (staffMode) return [];
    return (openings ?? []).map((opening) => ({
      id: opening.id,
      patient_id: "",
      doctor_id: opening.doctorId,
      scheduled_at: opening.start,
      duration_minutes: opening.durationMinutes,
      status: "scheduled" as const,
      notes: opening.bookable === false ? "booked" : "open",
      created_by: "",
      created_at: opening.start,
      patient: opening.bookable === false ? { id: "", name: labels?.booked || "Booked" } : undefined,
      doctor: { id: opening.doctorId, name: opening.doctorName },
    }));
  }, [labels?.booked, openings, staffMode]);

  const sourceAppointments = staffMode ? appointments : openingAppointments;

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return sourceAppointments.filter((appt) => {
      if (!appt.scheduled_at) return false;
      const apptDate = new Date(appt.scheduled_at);
      const weekStart = weekDays[0].date.getTime();
      const weekEnd = new Date(weekDays[6].date).setHours(23, 59, 59, 999);
      if (apptDate.getTime() < weekStart || apptDate.getTime() > weekEnd) return false;

      if (selectedDoctorId !== "all") {
        if (getApptDoctorId(appt) !== selectedDoctorId) return false;
      }

      if (q) {
        const patientName = appt.patient?.name?.toLowerCase() || "";
        const doctorName = appt.doctor?.name?.toLowerCase() || "";
        const notes = appt.notes?.toLowerCase() || "";
        return patientName.includes(q) || doctorName.includes(q) || notes.includes(q);
      }
      return true;
    });
  }, [sourceAppointments, weekDays, searchQuery, selectedDoctorId]);

  const { startHour: gridStartHour, endHour: gridEndHour } = useMemo(
    () => computeVisibleHourRange(weekDays.map((d) => d.date), filteredAppointments),
    [computeVisibleHourRange, weekDays, filteredAppointments]
  );

  const hours = useMemo(() => {
    const list: number[] = [];
    for (let h = gridStartHour; h <= gridEndHour; h++) list.push(h);
    return list;
  }, [gridStartHour, gridEndHour]);

  const appointmentsByDay = useMemo(() => {
    const map: Record<number, Appointment[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    filteredAppointments.forEach((appt) => {
      const d = new Date(appt.scheduled_at);
      const colIndex = weekDayColumnIndex(d);
      map[colIndex]?.push(appt);
    });
    return map;
  }, [filteredAppointments]);

  const expandSingleColumn = selectedDoctorId !== "all";

  const dayRenderItems = useMemo(() => {
    const map: Record<number, DayRenderItem[]> = {};
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      map[dayIndex] = computeDayRenderItems(
        appointmentsByDay[dayIndex] || [],
        dayIndex,
        gridStartHour,
        HOUR_HEIGHT,
        expandSingleColumn
      );
    }
    return map;
  }, [appointmentsByDay, expandSingleColumn, gridStartHour]);

  const gridMinHeightPx = hours.length * HOUR_HEIGHT;

  const currentHourFraction = liveTime.getHours() + liveTime.getMinutes() / 60;
  const isLiveTimeInRange =
    currentHourFraction >= gridStartHour && currentHourFraction <= gridEndHour + 1;
  const liveTimeTopPx = (currentHourFraction - gridStartHour) * HOUR_HEIGHT;
  const formattedLiveTime = formatStartTime(liveTime, activeLocale);

  const dayHasOpening = useCallback(
    (date: Date) => filteredAppointments.some((appt) => isSameCalendarDay(new Date(appt.scheduled_at), date)),
    [filteredAppointments]
  );

  const hourHasOpening = useCallback(
    (date: Date, hour: number) =>
      filteredAppointments.some((appt) => {
        const start = new Date(appt.scheduled_at);
        if (!isSameCalendarDay(start, date)) return false;
        const startMin = start.getHours() * 60 + start.getMinutes();
        const endMin = startMin + (appt.duration_minutes || 30);
        return endMin > hour * 60 && startMin < (hour + 1) * 60;
      }),
    [filteredAppointments]
  );

  const selectDisplayed = useCallback(
    (appt: Appointment) => {
      if (staffMode) {
        onSelectAppointment(appt);
        return;
      }
      const opening = (openings ?? []).find((item) => item.id === appt.id);
      if (opening && opening.bookable !== false) onSelectOpening?.(opening);
    },
    [onSelectAppointment, onSelectOpening, openings, staffMode]
  );

  const buildTooltipLines = (appt: Appointment) => {
    const doctorName = appt.doctor?.name || "—";
    if (!staffMode) {
      const when = displayLocale
        ? formatDateTimeWithLocale(appt.scheduled_at, displayLocale)
        : formatDateTime(appt.scheduled_at);
      return [
        doctorName,
        `${when} (${appt.duration_minutes} ${t("common.mins", "mins")})`,
      ];
    }
    const serviceLine = formatAppointmentServiceLine(appt, locale, formatCurrency);
    const lines = [
      `${t("appointments.patient", "Patient")}: ${appt.patient?.name || appt.patient_id}`,
      `${t("appointments.assignedDoctor", "Doctor")}: ${doctorName}`,
    ];
    if (serviceLine) {
      lines.push(`${t("appointments.visitService", "Service")}: ${serviceLine}`);
    }
    lines.push(
      `${t("appointments.scheduledAt", "Time")}: ${formatDateTime(appt.scheduled_at)} (${appt.duration_minutes} ${t("common.mins", "mins")})`,
      `${t("common.status", "Status")}: ${getLabel("appointmentStatus", appt.status)}`
    );
    return lines;
  };

  return (
    <div className="relative flex flex-col bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden select-none">
      {/* Doctor filter */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-gray-800 px-3 py-2.5 sm:px-4 bg-gray-50/50 dark:bg-gray-850/50">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 shrink-0">
          {labels?.doctor ?? t("appointments.filterDoctor", "Doctor")}
        </span>
        <button
          type="button"
          onClick={() => onSelectedDoctorIdChange("all")}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            selectedDoctorId === "all"
              ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300"
              : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          }`}
        >
          {labels?.allDoctors ?? t("appointments.allDoctors", "All Doctors")}
        </button>
        {doctorsForFilter.map((doc) => {
          const color = getDoctorColor(doc.id);
          const active = selectedDoctorId === doc.id;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => onSelectedDoctorIdChange(doc.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              }`}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${color.chip}`} aria-hidden />
              <span className="truncate max-w-[140px]">{doc.name}</span>
            </button>
          );
        })}
      </div>

      {/* Week strip + single-day list. The staff calendar uses this below the md breakpoint. */}
      <div className={calendarLayout === "day" ? "block" : "md:hidden"}>
        <WeekStrip
          weekDays={weekDays}
          appointmentsByDay={appointmentsByDay}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          getDoctorColor={getDoctorColor}
        />
        <MobileDayView
          hours={hours}
          selectedDate={selectedDate}
          appointments={filteredAppointments}
          doctorsForFilter={doctorsForFilter}
          getDoctorColor={getDoctorColor}
          onSelectAppointment={selectDisplayed}
          onSlotClick={staffMode ? onSlotClick : undefined}
          bookSlotLabel={t("appointments.clickToBook", "Click to book appointment")}
          canBookHour={(hour) =>
            staffMode ? isHourRowBookable(selectedDate, hour) : hourHasOpening(selectedDate, hour)
          }
          dayClosed={staffMode ? isClosedDay(selectedDate) : !dayHasOpening(selectedDate)}
          showPatient={staffMode}
          locale={activeLocale}
        />
      </div>

      {/* Desktop/tablet: 7-column weekly grid */}
      <div className={calendarLayout === "day" ? "hidden" : "hidden overflow-x-auto no-scrollbar md:block"}>
        <div className="min-w-[340px] md:min-w-0">
          <div
            className="grid grid-cols-[36px_repeat(7,minmax(0,1fr))] md:grid-cols-[5rem_repeat(7,minmax(0,1fr))] border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 md:bg-gray-50/60 md:dark:bg-gray-850 sticky top-0 z-10 md:z-20"
          >
            <div className="flex shrink-0 items-center justify-center border-e border-gray-200 py-2 dark:border-gray-800 md:py-3.5">
              <TimeIcon className="size-5 shrink-0 text-gray-400 dark:text-gray-500" />
            </div>
            {weekDays.map((day) => {
              const sundayText = "text-rose-500 dark:text-rose-400";
              const dayNumMuted = day.isSunday ? sundayText : "text-gray-700 dark:text-gray-300";
              const dayNameMuted = day.isSunday ? sundayText : "text-gray-500 dark:text-gray-400";

              return (
                <div
                  key={day.dayName + day.dayNum}
                  className={`flex min-w-0 flex-col items-center gap-0.5 px-0 py-2 text-center transition-colors max-md:px-0.5 md:flex-row md:justify-center md:gap-1.5 md:px-2 md:py-3.5 border-e border-gray-200/80 dark:border-gray-800 last:border-e-0 ${
                    day.isToday ? "bg-blue-50/40 dark:bg-blue-950/20" : ""
                  }`}
                >
                  <span
                    className={`text-[10px] font-medium leading-tight md:hidden ${dayNameMuted}`}
                  >
                    {day.dayNameNarrow}
                  </span>

                  {day.isToday ? (
                    <>
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-bold text-white shadow-xs md:hidden">
                        {day.dayNum}
                      </span>
                      <div className="hidden md:inline-flex md:items-center md:gap-1.5">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-500 text-sm font-bold text-white shadow-xs">
                          {day.dayNum}
                        </span>
                        <span className="text-sm font-bold text-brand-600 dark:text-brand-400">
                          {day.dayName}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className={`text-sm font-semibold leading-tight md:hidden ${dayNumMuted}`}>
                        {day.dayNum}
                      </span>
                      <div className="hidden md:inline-flex md:items-center md:gap-1.5 md:text-sm">
                        <span className={`font-semibold ${dayNumMuted}`}>{day.dayNum}</span>
                        <span className={`font-medium ${dayNameMuted}`}>{day.dayName}</span>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div
            className="relative grid grid-cols-[36px_repeat(7,minmax(0,1fr))] md:grid-cols-[5rem_repeat(7,minmax(0,1fr))]"
            style={{ minHeight: `${gridMinHeightPx}px` }}
          >
            <div className="shrink-0 border-e border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
              {hours.map((hour) => (
                <div
                  key={hour}
                  style={{ height: `${HOUR_HEIGHT}px` }}
                  className="relative border-b border-gray-100 px-1 text-end dark:border-gray-800/80 md:px-3"
                >
                  <span className="block pt-2 text-xs font-semibold leading-tight text-gray-400 dark:text-gray-500">
                    {formatHourLabel(hour, activeLocale)}
                  </span>
                </div>
              ))}
            </div>

            <div className="relative col-span-7 grid min-w-0 grid-cols-subgrid md:min-w-[700px]">
          <div className="absolute inset-0 pointer-events-none flex flex-col">
            {hours.map((hour) => (
              <div
                key={hour}
                style={{ height: `${HOUR_HEIGHT}px` }}
                className="w-full border-b border-gray-100 dark:border-gray-800/80"
              />
            ))}
          </div>

          {isLiveTimeInRange && (
            <div
              style={{ top: `${liveTimeTopPx}px` }}
              className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
            >
              <span className="absolute -start-9 w-9 -translate-y-1/2 rounded bg-blue-50 px-0.5 py-0.5 text-center text-[11px] font-bold leading-tight text-brand-500 shadow-xs dark:bg-blue-950/70 dark:text-brand-400 md:-start-20 md:w-16">
                {formattedLiveTime}
              </span>
              <div className="size-2.5 shrink-0 rounded-full bg-brand-500 shadow-xs -ms-1.5" />
              <div className="h-[2px] flex-1 bg-brand-500 shadow-xs" />
            </div>
          )}

          {weekDays.map((day, dayIndex) => {
            const items = dayRenderItems[dayIndex] || [];
            const dayClosed = staffMode ? isClosedDay(day.date) : !dayHasOpening(day.date);

            return (
              <div
                key={day.dayName + day.dayNum}
                className={`relative border-e border-gray-200/70 dark:border-gray-800 last:border-e-0 ${
                  day.isToday ? "bg-blue-50/20 dark:bg-blue-950/10" : ""
                } ${dayClosed ? "bg-gray-100/60 dark:bg-gray-800/50" : ""}`}
                onMouseLeave={() => setHoveredSlot(null)}
              >
                {hours.map((hour) => {
                  const isHovered = hoveredSlot?.dayIndex === dayIndex && hoveredSlot?.hour === hour;
                  const bookable = staffMode
                    ? !dayClosed && isHourRowBookable(day.date, hour)
                    : !dayClosed && hourHasOpening(day.date, hour);
                  const staffCanBook = staffMode && bookable;
                  return (
                    <div
                      key={hour}
                      style={{ height: `${HOUR_HEIGHT}px` }}
                      onMouseEnter={() => staffCanBook && setHoveredSlot({ dayIndex, hour })}
                      onClick={() => {
                        if (!staffCanBook) return;
                        const slotDate = new Date(day.date);
                        slotDate.setHours(hour, 0, 0, 0);
                        onSlotClick?.(slotDate);
                      }}
                      className={`group/slot relative w-full ${
                        !bookable
                          ? "cursor-not-allowed bg-gray-100/70 dark:bg-gray-800/40"
                          : staffCanBook
                            ? "cursor-pointer"
                            : ""
                      }`}
                      title={
                        staffCanBook
                          ? t("appointments.clickToBook", "Click to book appointment")
                          : undefined
                      }
                    >
                      {isHovered && staffCanBook && (
                        <div className="absolute inset-1 border-2 border-dashed border-brand-400 bg-blue-50/50 dark:bg-brand-950/30 rounded-xl flex items-center justify-center z-0 transition-all pointer-events-none">
                          <span className="text-[11px] font-semibold text-brand-600 dark:text-brand-400">
                            + {t("appointments.createButton", "Book Slot")}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}

                {items.map((item) => {
                  if (item.kind === "appointment") {
                    const doctorId = getApptDoctorId(item.appt);
                    const color = getDoctorColor(doctorId);
                    const docName = item.appt.doctor?.name || doctorsForFilter.find((d) => d.id === doctorId)?.name || "";
                    return (
                      <div
                        key={item.appt.id}
                        style={{
                          top: `${Math.max(item.topPx + 3, 3)}px`,
                          height: `${item.heightPx}px`,
                          insetInlineStart: item.insetStart,
                          width: item.width,
                        }}
                        className="absolute z-10"
                      >
                        <WeeklyAppointmentCard
                          appt={item.appt}
                          barColor={color.bar}
                          doctorDisplayName={docName}
                          doctorInitialsText={doctorInitials(docName)}
                          onSelect={selectDisplayed}
                          tooltipLines={buildTooltipLines(item.appt)}
                          showPatient={staffMode}
                          locale={activeLocale}
                        />
                      </div>
                    );
                  }

                  const popoverOpen = overflowPopover?.clusterKey === item.clusterKey;
                  return (
                    <div
                      key={item.clusterKey}
                      style={{
                        top: `${Math.max(item.topPx + 3, 3)}px`,
                        height: `${item.heightPx}px`,
                        insetInlineStart: item.insetStart,
                        width: item.width,
                      }}
                      className="absolute z-10"
                    >
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (popoverOpen) {
                            setOverflowPopover(null);
                            return;
                          }
                          setOverflowPopover({
                            clusterKey: item.clusterKey,
                            appointments: item.appointments,
                            triggerEl: e.currentTarget,
                          });
                        }}
                        className="flex h-full min-h-[26px] w-full items-center justify-center rounded-md border border-dashed border-gray-300 bg-gray-50 text-[10px] font-semibold text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                      >
                        +{item.count} {labels?.more ?? t("appointments.moreInSlot", "more")}
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })}
            </div>
          </div>
        </div>
      </div>

      {overflowPopover &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={overflowPopoverRef}
            role="dialog"
            aria-label={t("appointments.slotAppointments", "Appointments in this slot")}
            className="fixed z-[10000] max-h-[min(24rem,70vh)] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-gray-200 bg-white p-3 shadow-2xl dark:border-gray-700 dark:bg-gray-900"
            style={{ top: overflowPopoverPos.top, left: overflowPopoverPos.left }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <p className="mb-2 px-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              {t("appointments.slotAppointments", "Appointments in this slot")}
            </p>
            <ul className="space-y-1.5">
              {overflowPopover.appointments.map((appt) => {
                const doctorId = getApptDoctorId(appt);
                const color = getDoctorColor(doctorId);
                const docName =
                  appt.doctor?.name || doctorsForFilter.find((d) => d.id === doctorId)?.name || "—";
                const patientLabel = staffMode
                  ? appt.patient?.name || t("appointments.patient", "Patient")
                  : null;
                return (
                  <li key={appt.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOverflowPopover(null);
                        if (appt.notes === "booked") return;
                        selectDisplayed(appt);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-start hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      <span
                        className="mt-0.5 h-8 w-1 shrink-0 rounded-sm"
                        style={{ backgroundColor: color.bar }}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 space-y-0.5">
                        {patientLabel ? (
                          <span className="block text-sm font-semibold leading-snug text-gray-900 break-words dark:text-white">
                            {patientLabel}
                          </span>
                        ) : null}
                        <span className={`block break-words ${patientLabel ? "text-xs leading-snug text-gray-600 dark:text-gray-300" : "text-sm font-semibold leading-snug text-gray-900 dark:text-white"}`}>
                          {docName}
                        </span>
                        <span className="block text-[11px] leading-snug text-gray-500 dark:text-gray-400">
                          {formatTimeRange(appt, activeLocale)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
};
