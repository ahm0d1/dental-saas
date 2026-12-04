import { afterEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/lib/api", () => ({
  apiClient: { get, getPaginated: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { waitlistApi } from "./waitlistApi";

describe("waitlistApi.matches", () => {
  afterEach(() => {
    get.mockReset();
  });

  it("leaves out the patient who gave up the slot", async () => {
    get.mockResolvedValue([]);

    await waitlistApi.matches({
      doctor_id: "doctor-1",
      date: "2026-11-20",
      time: "10:00",
      duration_minutes: 30,
      exclude_patient_id: "patient-1",
    });

    expect(get).toHaveBeenCalledWith("/waitlist/matches", {
      doctor_id: "doctor-1",
      date: "2026-11-20",
      time: "10:00",
      duration_minutes: 30,
      exclude_patient_id: "patient-1",
    });
  });

  it("sends no exclusion when there is no patient", async () => {
    get.mockResolvedValue([]);

    await waitlistApi.matches({ doctor_id: "doctor-1", date: "2026-11-20", time: "10:00", duration_minutes: 30 });

    expect(get.mock.calls[0][1].exclude_patient_id).toBeUndefined();
  });
});
