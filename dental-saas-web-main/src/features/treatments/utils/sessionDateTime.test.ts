import { describe, expect, it, vi, afterEach } from "vitest";
import { localDateYmd, sessionDateTimeIso } from "./sessionDateTime";

describe("sessionDateTimeIso", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses current time when date is today", () => {
    vi.useFakeTimers();
    const now = new Date(2026, 9, 12, 15, 30, 0);
    vi.setSystemTime(now);
    const today = localDateYmd(now);
    expect(sessionDateTimeIso(today)).toBe(now.toISOString());
  });

  it("uses 09:00 local for non-today dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 31, 12, 0, 0));
    const iso = sessionDateTimeIso("2026-11-01");
    const parsed = new Date(iso);
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(10);
    expect(parsed.getDate()).toBe(1);
    expect(parsed.getHours()).toBe(9);
    expect(parsed.getMinutes()).toBe(0);
  });
});
