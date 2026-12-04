import { describe, expect, it } from "vitest";
import { createDefaultClinicWorkingHours } from "@/features/clinic/hours/defaults";
import { WaitlistEntry } from "../types";
import {
  detectWaitlistPeriod,
  emptyWaitlistForm,
  mapWaitlistFormToPayload,
  mapWaitlistFormToUpdatePayload,
  validateWaitlistForm,
  waitlistPeriodPresets,
  WaitlistFormValues,
} from "./waitlistFormPayload";

const today = "2026-11-13";
const presets = waitlistPeriodPresets(createDefaultClinicWorkingHours());

const valid: WaitlistFormValues = {
  ...emptyWaitlistForm(today),
  patientId: "patient-1",
  durationMinutes: "30",
};

const entry: WaitlistEntry = {
  id: "entry-1",
  patient: { id: "patient-1", full_name: "Nada Hassan", phone: null, date_of_birth: null, age: null },
  preferred_doctor: null,
  treatment: null,
  date_from: "2026-11-01",
  date_to: null,
  time_from: "09:00",
  time_to: "15:00",
  duration_minutes: 30,
  status: "waiting",
  is_expired: false,
  appointment_id: null,
  notes: null,
  created_at: "2026-10-31T08:00:00.000Z",
};

describe("waitlistPeriodPresets", () => {
  it("splits the clinic day at 15:00 using the earliest opening and latest closing", () => {
    const schedule = createDefaultClinicWorkingHours();
    schedule.saturday = { is_open: true, open: "10:00", close: "22:00" };
    schedule.friday = { is_open: false, open: "07:00", close: "23:00" };

    expect(waitlistPeriodPresets(schedule)).toEqual({
      morning: { from: "09:00", to: "15:00" },
      evening: { from: "15:00", to: "22:00" },
    });
  });

  it("has no morning for an evening-only clinic", () => {
    const schedule = createDefaultClinicWorkingHours();
    for (const day of Object.keys(schedule) as (keyof typeof schedule)[]) {
      schedule[day] = { is_open: true, open: "16:00", close: "22:00" };
    }

    expect(waitlistPeriodPresets(schedule)).toEqual({
      morning: null,
      evening: { from: "15:00", to: "22:00" },
    });
  });
});

describe("detectWaitlistPeriod", () => {
  it("maps saved windows back to presets, custom or any time", () => {
    expect(detectWaitlistPeriod(null, null, presets)).toBe("any");
    expect(detectWaitlistPeriod("09:00", "15:00", presets)).toBe("morning");
    expect(detectWaitlistPeriod("15:00", "21:00", presets)).toBe("evening");
    expect(detectWaitlistPeriod("10:00", "12:00", presets)).toBe("custom");
  });
});

describe("mapWaitlistFormToPayload", () => {
  it("sends the date range, a null window for any time, and null doctor and treatment", () => {
    const payload = mapWaitlistFormToPayload(
      { ...valid, dateTo: "2026-11-20", notes: " call first " },
      presets
    );

    expect(payload).toEqual({
      patient_id: "patient-1",
      preferred_doctor_id: null,
      treatment_template_id: null,
      date_from: today,
      date_to: "2026-11-20",
      time_from: null,
      time_to: null,
      duration_minutes: 30,
      notes: "call first",
    });
    expect(payload).not.toHaveProperty("preferred_date");
    expect(payload).not.toHaveProperty("preferred_time");
  });

  it("sends the preset or custom window and an open-ended range", () => {
    expect(mapWaitlistFormToPayload({ ...valid, period: "evening" }, presets)).toMatchObject({
      date_to: null,
      time_from: "15:00",
      time_to: "21:00",
    });
    expect(
      mapWaitlistFormToPayload({ ...valid, period: "custom", timeFrom: "10:00", timeTo: "12:30" }, presets)
    ).toMatchObject({ time_from: "10:00", time_to: "12:30" });
  });

  it("defaults duration from the visit service when the user has not typed one", () => {
    const payload = mapWaitlistFormToPayload(
      { ...valid, treatmentTemplateId: "template-1", durationMinutes: "", treatmentEstimatedMinutes: 45 },
      presets
    );

    expect(payload.duration_minutes).toBe(45);
    expect(payload.treatment_template_id).toBe("template-1");
  });
});

describe("mapWaitlistFormToUpdatePayload", () => {
  it("leaves out patient_id and dates the user did not change", () => {
    const payload = mapWaitlistFormToUpdatePayload(
      { ...valid, dateFrom: "2026-11-01", dateTo: "", period: "morning", notes: "call later" },
      presets,
      entry
    );

    expect(payload).not.toHaveProperty("patient_id");
    expect(payload).not.toHaveProperty("date_from");
    expect(payload).not.toHaveProperty("date_to");
    expect(payload).toMatchObject({ time_from: "09:00", time_to: "15:00", notes: "call later" });
  });

  it("sends dates the user changed", () => {
    const payload = mapWaitlistFormToUpdatePayload(
      { ...valid, dateFrom: "2026-11-15", dateTo: "2026-11-18" },
      presets,
      entry
    );

    expect(payload).toMatchObject({ date_from: "2026-11-15", date_to: "2026-11-18" });
  });
});

describe("validateWaitlistForm", () => {
  it("rejects a past start date, except an unchanged one on edit", () => {
    expect(validateWaitlistForm({ ...valid, dateFrom: "2026-11-01" }, today, presets).date_from).toBe(
      "date_past"
    );
    expect(
      validateWaitlistForm({ ...valid, dateFrom: "2026-11-01" }, today, presets, "2026-11-01").date_from
    ).toBeUndefined();
  });

  it("rejects an end date before the start date", () => {
    expect(
      validateWaitlistForm({ ...valid, dateFrom: "2026-11-20", dateTo: "2026-11-19" }, today, presets).date_to
    ).toBe("date_to_before_from");
  });

  it("needs both custom times, in order", () => {
    const custom = { ...valid, period: "custom" as const };
    expect(validateWaitlistForm({ ...custom, timeFrom: "10:00" }, today, presets).time_to).toBe(
      "time_window_required"
    );
    expect(
      validateWaitlistForm({ ...custom, timeFrom: "12:00", timeTo: "11:00" }, today, presets).time_to
    ).toBe("time_order");
  });

  it("rejects a window shorter than the duration", () => {
    expect(
      validateWaitlistForm(
        { ...valid, period: "custom", timeFrom: "10:00", timeTo: "10:20" },
        today,
        presets
      ).time_to
    ).toBe("window_short");
    expect(
      validateWaitlistForm({ ...valid, period: "morning", durationMinutes: "120" }, today, presets)
    ).toEqual({});
  });

  it("rejects a duration below 5 or above 120", () => {
    expect(validateWaitlistForm({ ...valid, durationMinutes: "4" }, today, presets).duration_minutes).toBe(
      "duration_range"
    );
    expect(validateWaitlistForm({ ...valid, durationMinutes: "121" }, today, presets).duration_minutes).toBe(
      "duration_range"
    );
  });
});
