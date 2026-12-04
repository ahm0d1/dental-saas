import { describe, expect, it } from "vitest";
import { defaultMonth, monthRange, validateCustomRange } from "./historyRange";

describe("treasury history range", () => {
  it("builds a calendar month that stays inside 93 days", () => {
    expect(defaultMonth("2026-11-06")).toBe("2026-11");
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(monthRange("2026-13")).toBeNull();
  });

  it("accepts a custom range only when from is on or before to and the span is at most 93 days", () => {
    expect(validateCustomRange("2026-11-06", "2026-11-06")).toBeNull();
    expect(validateCustomRange("2026-01-01", "2026-04-03")).toBeNull();
    expect(validateCustomRange("2026-11-07", "2026-11-06")).toBe("order");
    expect(validateCustomRange("2026-02-31", "2026-03-01")).toBe("order");
    expect(validateCustomRange("2026-01-01", "2026-04-04")).toBe("length");
  });
});
