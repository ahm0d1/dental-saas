import { describe, expect, it } from "vitest";
import { WaitlistEntry } from "../types";
import { waitlistBookingStart, waitlistDatesLabel, waitlistTimeLabel } from "./waitlistDisplay";

const t = (_key: string, fallback?: string) => fallback ?? _key;

const entry: WaitlistEntry = {
  id: "entry-1",
  patient: { id: "patient-1", full_name: "Nada Hassan", phone: null, date_of_birth: null, age: null },
  preferred_doctor: null,
  treatment: null,
  date_from: "2026-11-02",
  date_to: "2026-11-06",
  time_from: "10:00",
  time_to: "15:00",
  duration_minutes: 30,
  status: "waiting",
  is_expired: false,
  appointment_id: null,
  notes: null,
  created_at: "2026-10-31T08:00:00.000Z",
};

describe("waitlist display labels", () => {
  it("shows a range, a single day or an open-ended start", () => {
    expect(waitlistDatesLabel(entry, "en", t)).toBe("Nov 2, 2026 → Nov 6, 2026");
    expect(waitlistDatesLabel({ ...entry, date_to: "2026-11-02" }, "en", t)).toBe("Nov 2, 2026");
    expect(waitlistDatesLabel({ ...entry, date_to: null }, "en", t)).toBe("From Nov 2, 2026");
  });

  it("shows the window or any time", () => {
    expect(waitlistTimeLabel(entry, "en", t)).toBe("10:00 AM–03:00 PM");
    expect(waitlistTimeLabel({ ...entry, time_from: null, time_to: null }, "en", t)).toBe("Any time");
  });
});

describe("waitlistBookingStart", () => {
  it("starts at the later of the slot start and the window start", () => {
    expect(waitlistBookingStart("09:00", entry)).toBe("10:00");
    expect(waitlistBookingStart("11:30", entry)).toBe("11:30");
    expect(waitlistBookingStart("09:00", { ...entry, time_from: null, time_to: null })).toBe("09:00");
  });
});
