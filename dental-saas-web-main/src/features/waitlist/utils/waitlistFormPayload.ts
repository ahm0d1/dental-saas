import { parseTimeToMinutes } from "@/features/clinic/hours/clinicHoursUtils";
import type { ClinicWorkingHoursSchedule } from "@/features/clinic/hours/types";
import { CreateWaitlistEntryPayload, UpdateWaitlistEntryPayload, WaitlistEntry } from "../types";

export const WAITLIST_DURATION_MIN = 5;
export const WAITLIST_DURATION_MAX = 120;

/** Morning ends and evening starts here. */
export const WAITLIST_DAY_SPLIT = "15:00";

export type WaitlistPeriod = "morning" | "evening" | "any" | "custom";

export interface WaitlistTimeWindow {
  from: string;
  to: string;
}

/** Null when the clinic has no hours on that side of the split. */
export interface WaitlistPeriodPresets {
  morning: WaitlistTimeWindow | null;
  evening: WaitlistTimeWindow | null;
}

export interface WaitlistFormValues {
  patientId: string;
  preferredDoctorId: string;
  treatmentTemplateId: string;
  dateFrom: string;
  /** Empty means open-ended. */
  dateTo: string;
  period: WaitlistPeriod;
  /** Used only when period is "custom". */
  timeFrom: string;
  timeTo: string;
  /** Raw duration input. Empty means the user has not typed one. */
  durationMinutes: string;
  notes: string;
  treatmentEstimatedMinutes: number | null;
}

export type WaitlistClientErrorCode =
  | "patient_required"
  | "date_required"
  | "date_past"
  | "date_to_before_from"
  | "time_window_required"
  | "time_order"
  | "window_short"
  | "duration_required"
  | "duration_range";

export interface WaitlistClientErrors {
  patient_id?: WaitlistClientErrorCode;
  date_from?: WaitlistClientErrorCode;
  date_to?: WaitlistClientErrorCode;
  time_from?: WaitlistClientErrorCode;
  time_to?: WaitlistClientErrorCode;
  duration_minutes?: WaitlistClientErrorCode;
}

export function emptyWaitlistForm(today = ""): WaitlistFormValues {
  return {
    patientId: "",
    preferredDoctorId: "",
    treatmentTemplateId: "",
    dateFrom: today,
    dateTo: "",
    period: "any",
    timeFrom: "",
    timeTo: "",
    durationMinutes: "",
    notes: "",
    treatmentEstimatedMinutes: null,
  };
}

function clock(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed.slice(0, 5) : "";
}

/**
 * Morning runs from the earliest opening to 15:00 and evening from 15:00 to
 * the latest closing, over the days the clinic is open.
 */
export function waitlistPeriodPresets(schedule: ClinicWorkingHoursSchedule): WaitlistPeriodPresets {
  const openDays = Object.values(schedule).filter((day) => day?.is_open);
  if (openDays.length === 0) return { morning: null, evening: null };

  const earliestOpen = openDays
    .map((day) => clock(day.open))
    .reduce((min, value) => (parseTimeToMinutes(value) < parseTimeToMinutes(min) ? value : min));
  const latestClose = openDays
    .map((day) => clock(day.close))
    .reduce((max, value) => (parseTimeToMinutes(value) > parseTimeToMinutes(max) ? value : max));

  const split = parseTimeToMinutes(WAITLIST_DAY_SPLIT);

  return {
    morning:
      parseTimeToMinutes(earliestOpen) < split
        ? { from: earliestOpen, to: WAITLIST_DAY_SPLIT }
        : null,
    evening:
      parseTimeToMinutes(latestClose) > split
        ? { from: WAITLIST_DAY_SPLIT, to: latestClose }
        : null,
  };
}

/** The preset a saved window equals, else "custom"; no window is "any". */
export function detectWaitlistPeriod(
  timeFrom: string | null,
  timeTo: string | null,
  presets: WaitlistPeriodPresets
): WaitlistPeriod {
  const from = clock(timeFrom);
  const to = clock(timeTo);
  if (!from && !to) return "any";
  if (presets.morning && presets.morning.from === from && presets.morning.to === to) return "morning";
  if (presets.evening && presets.evening.from === from && presets.evening.to === to) return "evening";
  return "custom";
}

export function waitlistEntryToForm(
  entry: WaitlistEntry,
  presets: WaitlistPeriodPresets
): WaitlistFormValues {
  const period = detectWaitlistPeriod(entry.time_from, entry.time_to, presets);
  return {
    patientId: entry.patient.id,
    preferredDoctorId: entry.preferred_doctor?.id ?? "",
    treatmentTemplateId: entry.treatment?.id ?? "",
    dateFrom: entry.date_from,
    dateTo: entry.date_to ?? "",
    period,
    timeFrom: period === "custom" ? clock(entry.time_from) : "",
    timeTo: period === "custom" ? clock(entry.time_to) : "",
    durationMinutes: String(entry.duration_minutes),
    notes: entry.notes ?? "",
    treatmentEstimatedMinutes: entry.treatment?.estimated_duration_minutes ?? null,
  };
}

/** The window the form describes; null means any time. */
export function resolveWaitlistWindow(
  values: WaitlistFormValues,
  presets: WaitlistPeriodPresets
): WaitlistTimeWindow | null {
  switch (values.period) {
    case "morning":
      return presets.morning;
    case "evening":
      return presets.evening;
    case "custom": {
      const from = clock(values.timeFrom);
      const to = clock(values.timeTo);
      return from && to ? { from, to } : null;
    }
    case "any":
      return null;
  }
}

/**
 * Uses the selected visit service's estimated duration only when the duration
 * field is empty. A typed value, including an out-of-range one, is kept.
 */
export function resolveWaitlistDuration(
  typedDuration: string,
  treatmentEstimatedMinutes: number | null | undefined
): number | undefined {
  const trimmed = typedDuration.trim();
  if (trimmed !== "") {
    if (!/^\d+$/.test(trimmed)) return Number.NaN;
    return Number(trimmed);
  }

  if (treatmentEstimatedMinutes == null || !Number.isInteger(treatmentEstimatedMinutes)) {
    return undefined;
  }

  return treatmentEstimatedMinutes;
}

export function mapWaitlistFormToPayload(
  values: WaitlistFormValues,
  presets: WaitlistPeriodPresets
): CreateWaitlistEntryPayload {
  const duration = resolveWaitlistDuration(values.durationMinutes, values.treatmentEstimatedMinutes);
  const window = resolveWaitlistWindow(values, presets);
  const notes = values.notes.trim();

  const payload: CreateWaitlistEntryPayload = {
    patient_id: values.patientId,
    preferred_doctor_id: values.preferredDoctorId || null,
    treatment_template_id: values.treatmentTemplateId || null,
    date_from: values.dateFrom,
    date_to: values.dateTo.trim() || null,
    time_from: window?.from ?? null,
    time_to: window?.to ?? null,
    notes: notes || null,
  };

  if (duration !== undefined && Number.isInteger(duration)) {
    payload.duration_minutes = duration;
  }

  return payload;
}

/**
 * Same as create, without patient_id (the server does not accept it on update).
 * Dates the user did not change are left out: an entry that has waited for a
 * while has a start date in the past, which the server only rejects when sent.
 */
export function mapWaitlistFormToUpdatePayload(
  values: WaitlistFormValues,
  presets: WaitlistPeriodPresets,
  original: WaitlistEntry
): UpdateWaitlistEntryPayload {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { patient_id, ...payload }: UpdateWaitlistEntryPayload & { patient_id?: string } =
    mapWaitlistFormToPayload(values, presets);

  if (payload.date_from === original.date_from) delete payload.date_from;
  if ((payload.date_to ?? null) === original.date_to) delete payload.date_to;

  return payload;
}

export function validateWaitlistForm(
  values: WaitlistFormValues,
  today: string,
  presets: WaitlistPeriodPresets,
  /** On edit: an unchanged start date may already be in the past. */
  originalDateFrom?: string
): WaitlistClientErrors {
  const errors: WaitlistClientErrors = {};

  if (!values.patientId.trim()) {
    errors.patient_id = "patient_required";
  }

  const dateFrom = values.dateFrom.trim();
  const dateTo = values.dateTo.trim();
  if (!dateFrom) {
    errors.date_from = "date_required";
  } else if (dateFrom < today && dateFrom !== originalDateFrom) {
    errors.date_from = "date_past";
  } else if (dateTo && dateTo < dateFrom) {
    errors.date_to = "date_to_before_from";
  }

  const duration = resolveWaitlistDuration(values.durationMinutes, values.treatmentEstimatedMinutes);
  if (duration === undefined) {
    errors.duration_minutes = "duration_required";
  } else if (
    !Number.isInteger(duration) ||
    duration < WAITLIST_DURATION_MIN ||
    duration > WAITLIST_DURATION_MAX
  ) {
    errors.duration_minutes = "duration_range";
  }

  if (values.period === "custom") {
    const from = clock(values.timeFrom);
    const to = clock(values.timeTo);
    if (!from) errors.time_from = "time_window_required";
    if (!to) errors.time_to = "time_window_required";
    if (from && to && parseTimeToMinutes(to) <= parseTimeToMinutes(from)) {
      errors.time_to = "time_order";
    }
  }

  const window = resolveWaitlistWindow(values, presets);
  if (
    window &&
    !errors.time_to &&
    !errors.duration_minutes &&
    typeof duration === "number" &&
    parseTimeToMinutes(window.to) - parseTimeToMinutes(window.from) < duration
  ) {
    errors.time_to = "window_short";
  }

  return errors;
}
