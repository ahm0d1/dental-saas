"use client";

import React, { useMemo, useState } from "react";
import { formatDate } from "@/lib/i18n/formatters";
import { CalendarToolbar } from "@/features/appointments/components/CalendarToolbar";
import { WEEKLY_DOCTOR_COLORS } from "@/features/appointments/components/CalendarWeeklyGrid";
import { portalCopy, PortalLocale } from "./portalCopy";

export type PublicSlot = {
  doctor_public_id: string;
  doctor_name: string;
  start_at: string;
};

export type PublicUnavailable = PublicSlot & {
  duration_minutes: number;
};

export type PublicDoctor = {
  public_id: string;
  name: string;
};

type Clock = { date: string; hour: number; minute: string; time: string };

const clockFormatters = new Map<string, { parts: Intl.DateTimeFormat; time: Intl.DateTimeFormat }>();

function formatters(timeZone: string): { parts: Intl.DateTimeFormat; time: Intl.DateTimeFormat } {
  const cached = clockFormatters.get(timeZone);
  if (cached) return cached;
  const created = {
    parts: new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }),
    time: new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }),
  };
  clockFormatters.set(timeZone, created);
  return created;
}

function clinicClock(iso: string, timeZone: string): Clock {
  const { parts, time } = formatters(timeZone);
  const date = new Date(iso);
  const parsed = Object.fromEntries(parts.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    date: `${parsed.year}-${parsed.month}-${parsed.day}`,
    hour: Number(parsed.hour),
    minute: parsed.minute,
    time: time.format(date),
  };
}

type DrawnBlock = PublicUnavailable & { minute: number; time: string };
type HourCell = { open: PublicSlot[]; blocked: DrawnBlock[] };
type DayPlan = {
  spanHours: number[];
  filledHours: number[];
  byHour: Map<number, HourCell>;
  byDoctorHour: Map<string, HourCell>;
};

const EMPTY_CELL: HourCell = { open: [], blocked: [] };

function cellFor(map: Map<string, HourCell>, key: string): HourCell {
  const existing = map.get(key);
  if (existing) return existing;
  const created: HourCell = { open: [], blocked: [] };
  map.set(key, created);
  return created;
}

function hourCell(map: Map<number, HourCell>, hour: number): HourCell {
  const existing = map.get(hour);
  if (existing) return existing;
  const created: HourCell = { open: [], blocked: [] };
  map.set(hour, created);
  return created;
}

function buildPlans(slots: PublicSlot[], unavailable: PublicUnavailable[], timeZone: string, now: number): Map<string, DayPlan> {
  const plans = new Map<string, DayPlan>();
  const bounds = new Map<string, { min: number; max: number }>();
  const ensure = (date: string): DayPlan => {
    const existing = plans.get(date);
    if (existing) return existing;
    const created: DayPlan = {
      spanHours: [],
      filledHours: [],
      byHour: new Map(),
      byDoctorHour: new Map(),
    };
    plans.set(date, created);
    return created;
  };
  const place = (slot: PublicSlot, blocked: PublicUnavailable | null) => {
    if (Date.parse(slot.start_at) < now) return;
    const clock = clinicClock(slot.start_at, timeZone);
    const plan = ensure(clock.date);
    const mixed = hourCell(plan.byHour, clock.hour);
    const own = cellFor(plan.byDoctorHour, `${slot.doctor_public_id}|${clock.hour}`);
    if (blocked) {
      const drawn: DrawnBlock = { ...blocked, minute: Number(clock.minute), time: clock.time };
      mixed.blocked.push(drawn);
      own.blocked.push(drawn);
    } else {
      mixed.open.push(slot);
      own.open.push(slot);
    }
    const edge = bounds.get(clock.date);
    if (!edge) bounds.set(clock.date, { min: clock.hour, max: clock.hour });
    else {
      edge.min = Math.min(edge.min, clock.hour);
      edge.max = Math.max(edge.max, clock.hour);
    }
  };
  for (const slot of slots) place(slot, null);
  for (const slot of unavailable) place(slot, slot);
  for (const [date, plan] of plans) {
    const edge = bounds.get(date);
    if (!edge) continue;
    plan.spanHours = Array.from({ length: edge.max - edge.min + 1 }, (_, index) => edge.min + index);
    plan.filledHours = [...plan.byHour.keys()].sort((a, b) => a - b);
    for (const hour of plan.byHour.values()) {
      hour.open.sort((a, b) => a.start_at.localeCompare(b.start_at) || a.doctor_name.localeCompare(b.doctor_name));
      hour.blocked.sort((a, b) => a.start_at.localeCompare(b.start_at));
    }
    for (const hour of plan.byDoctorHour.values()) {
      hour.open.sort((a, b) => a.start_at.localeCompare(b.start_at));
      hour.blocked.sort((a, b) => a.start_at.localeCompare(b.start_at));
    }
  }
  return plans;
}

/** The Arabic portal shows ص/م instead of AM/PM. */
function localizeAmPm(label: string, lang: PortalLocale): string {
  return lang === "ar" ? label.replace("AM", "ص").replace("PM", "م") : label;
}

function hourLabel(hour: number, lang: PortalLocale): string {
  const suffix = hour >= 12 ? "PM" : "AM";
  const twelve = hour % 12 || 12;
  return localizeAmPm(`${twelve}:00 ${suffix}`, lang);
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function slotId(slot: { doctor_public_id: string; start_at: string }): string {
  return `${slot.doctor_public_id}|${slot.start_at}`;
}

function HourSquare({
  openSlots,
  blocked,
  onSelect,
  selectedId,
  bookedLabel,
  bookLabel,
  caption,
  lang,
}: {
  openSlots: PublicSlot[];
  blocked: DrawnBlock[];
  onSelect: (slot: PublicSlot) => void;
  selectedId?: string | null;
  bookedLabel: string;
  bookLabel: string;
  caption?: string;
  lang: PortalLocale;
}) {
  if (openSlots.length === 0 && blocked.length === 0) return null;
  const next = openSlots[0] ?? null;
  const picked = next !== null && openSlots.some((slot) => slotId(slot) === selectedId);
  return (
    <div
      role={next ? "button" : undefined}
      tabIndex={next ? 0 : undefined}
      onClick={() => {
        if (next) onSelect(next);
      }}
      onKeyDown={(event) => {
        if (!next) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(next);
        }
      }}
      className={`group/slot relative h-[120px] w-full overflow-hidden bg-white dark:bg-gray-900 ${
        next ? "cursor-pointer" : ""
      } ${picked ? "ring-2 ring-inset ring-brand-500" : ""}`}
    >
      {caption ? (
        <span dir="ltr" className="absolute start-1 top-1 z-[1] text-[11px] font-semibold text-gray-400">
          {caption}
        </span>
      ) : null}
      {blocked.map((slot) => {
        const top = (slot.minute / 60) * 100;
        const height = Math.max(18, Math.min(100 - top, (slot.duration_minutes / 60) * 100));
        return (
          <div
            key={`off-${slotId(slot)}`}
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-x-1 z-[2] flex items-center overflow-hidden rounded-md border border-gray-300 bg-gray-300 px-1.5 text-[11px] font-medium text-gray-600 dark:border-gray-600 dark:bg-gray-600 dark:text-gray-100"
            style={{ top: `${top}%`, height: `${height}%` }}
          >
            <span dir="ltr" className="truncate">
              {localizeAmPm(slot.time, lang)} · {bookedLabel}
            </span>
          </div>
        );
      })}
      {next ? (
        <div className="pointer-events-none absolute inset-1 z-0 hidden items-center justify-center rounded-xl border-2 border-dashed border-brand-400 bg-blue-50/50 group-hover/slot:flex dark:bg-brand-950/30">
          <span className="text-[11px] font-semibold text-brand-600 dark:text-brand-400">+ {bookLabel}</span>
        </div>
      ) : null}
    </div>
  );
}

export function PublicSlotCalendar({
  title,
  slots,
  unavailable = [],
  doctors = [],
  timezone,
  lang,
  onSelect,
  currentDate,
  onCurrentDateChange,
  selectedId,
  subtitle,
  trailing,
}: {
  title: string;
  slots: PublicSlot[];
  unavailable?: PublicUnavailable[];
  doctors?: PublicDoctor[];
  timezone: string;
  lang: PortalLocale;
  onSelect: (slot: PublicSlot) => void;
  currentDate: Date;
  onCurrentDateChange: (date: Date) => void;
  selectedId?: string | null;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const copy = portalCopy[lang];
  const [mobileDoctorId, setMobileDoctorId] = useState("");

  const columns = useMemo<PublicDoctor[]>(() => {
    if (doctors.length > 0) return doctors;
    const seen = new Map<string, string>();
    for (const slot of [...slots, ...unavailable]) {
      if (!seen.has(slot.doctor_public_id)) seen.set(slot.doctor_public_id, slot.doctor_name);
    }
    return [...seen.entries()].map(([public_id, name]) => ({ public_id, name }));
  }, [doctors, slots, unavailable]);

  const activeDoctor = columns.find((doctor) => doctor.public_id === mobileDoctorId) ?? columns[0];

  const dateLabel = useMemo(
    () => formatDate(currentDate, lang, { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
    [currentDate, lang]
  );

  const shift = (days: number) => {
    const next = new Date(currentDate);
    next.setDate(next.getDate() + days);
    onCurrentDateChange(next);
  };

  const selectedDay = dayKey(currentDate);
  const plans = useMemo(
    () => buildPlans(slots, unavailable, timezone, Date.now()),
    [slots, unavailable, timezone]
  );
  const selectedPlan = plans.get(selectedDay);
  const hours = selectedPlan?.spanHours ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <CalendarToolbar
        title={title}
        tabs={[]}
        activeTab="day"
        onTabChange={() => undefined}
        dateLabel={dateLabel}
        onPrevious={() => shift(-1)}
        onNext={() => shift(1)}
        onToday={() => onCurrentDateChange(new Date())}
        todayLabel={copy.today}
        previousLabel={copy.previous}
        nextLabel={copy.next}
        isRTL={lang === "ar"}
        subtitle={subtitle}
        trailing={trailing}
      />

      <>
          <div className="space-y-3 md:hidden">
            {columns.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto">
                {columns.map((doctor, index) => {
                  const color = WEEKLY_DOCTOR_COLORS[index % WEEKLY_DOCTOR_COLORS.length];
                  const active = activeDoctor?.public_id === doctor.public_id;
                  return (
                    <button
                      key={doctor.public_id}
                      type="button"
                      onClick={() => setMobileDoctorId(doctor.public_id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                        active
                          ? "border-brand-500 bg-brand-50 text-brand-700"
                          : "border-gray-200 bg-white text-gray-600"
                      }`}
                    >
                      <span className={`size-2 rounded-full ${color.chip}`} />
                      {doctor.name}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <HourList
              plan={selectedPlan}
              doctorId={activeDoctor?.public_id}
              selectedId={selectedId}
              bookedLabel={copy.unavailableTime}
              bookLabel={copy.bookSlot}
              emptyLabel={copy.empty}
              onSelect={onSelect}
              lang={lang}
            />
          </div>

          <div className="hidden max-h-[70vh] overflow-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 md:block">
            {columns.length === 0 || hours.length === 0 ? (
              <p className="p-4 text-sm text-gray-500">{copy.empty}</p>
            ) : (
              <div
                className="grid min-w-full"
                style={{ gridTemplateColumns: `5.75rem repeat(${columns.length}, minmax(9rem, 1fr))` }}
              >
                <div className="sticky start-0 top-0 z-30 border-b border-e border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900" />
                {columns.map((doctor, index) => {
                  const color = WEEKLY_DOCTOR_COLORS[index % WEEKLY_DOCTOR_COLORS.length];
                  return (
                    <div
                      key={doctor.public_id}
                      className="sticky top-0 z-20 flex items-center gap-2 border-b border-e border-gray-200 bg-gray-50 px-2 py-2 dark:border-gray-800 dark:bg-gray-900"
                    >
                      <span className="h-8 w-1 shrink-0 rounded-sm" style={{ backgroundColor: color.bar }} />
                      <span className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{doctor.name}</span>
                    </div>
                  );
                })}
                {hours.map((hour) => (
                  <React.Fragment key={hour}>
                    <div className="sticky start-0 z-10 border-b border-e border-gray-100 bg-white px-1 py-2 text-end text-xs font-semibold text-gray-400 dark:border-gray-800 dark:bg-gray-900">
                      <span dir="ltr">{hourLabel(hour, lang)}</span>
                    </div>
                    {columns.map((doctor) => {
                      const cell = selectedPlan?.byDoctorHour.get(`${doctor.public_id}|${hour}`) ?? EMPTY_CELL;
                      return (
                        <div key={`${doctor.public_id}-${hour}`} className="border-b border-e border-gray-100 dark:border-gray-800">
                          <HourSquare
                            openSlots={cell.open}
                            blocked={cell.blocked}
                            onSelect={onSelect}
                            selectedId={selectedId}
                            bookedLabel={copy.unavailableTime}
                            bookLabel={copy.bookSlot}
                            lang={lang}
                          />
                        </div>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </>
    </div>
  );
}

function HourList({
  plan,
  doctorId,
  selectedId,
  bookedLabel,
  bookLabel,
  emptyLabel,
  onSelect,
  lang,
}: {
  plan?: DayPlan;
  doctorId?: string;
  selectedId?: string | null;
  bookedLabel: string;
  bookLabel: string;
  emptyLabel: string;
  onSelect: (slot: PublicSlot) => void;
  lang: PortalLocale;
}) {
  const hours = !plan
    ? []
    : doctorId
      ? plan.filledHours.filter((hour) => {
          const cell = plan.byDoctorHour.get(`${doctorId}|${hour}`);
          return cell !== undefined && (cell.open.length > 0 || cell.blocked.length > 0);
        })
      : plan.filledHours;
  if (!plan || hours.length === 0) {
    return <p className="px-1 py-2 text-[11px] text-gray-400">{emptyLabel}</p>;
  }
  return (
    <div className="divide-y divide-gray-100 dark:divide-gray-800">
      {hours.map((hour) => {
        const cell = doctorId
          ? (plan.byDoctorHour.get(`${doctorId}|${hour}`) ?? EMPTY_CELL)
          : (plan.byHour.get(hour) ?? EMPTY_CELL);
        return (
          <HourSquare
            key={hour}
            caption={hourLabel(hour, lang)}
            lang={lang}
            openSlots={cell.open}
            blocked={cell.blocked}
            onSelect={onSelect}
            selectedId={selectedId}
            bookedLabel={bookedLabel}
            bookLabel={bookLabel}
          />
        );
      })}
    </div>
  );
}
