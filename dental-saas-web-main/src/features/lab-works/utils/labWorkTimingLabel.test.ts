import { describe, expect, it } from "vitest";
import { labWorkTimingLabel } from "./labWorkTimingLabel";

const t = (_key: string, fallback?: string) => fallback ?? "";

describe("labWorkTimingLabel", () => {
  it("describes open cases by how soon they are due", () => {
    expect(labWorkTimingLabel({ kind: "overdue", days: 2 }, t)).toBe("Overdue");
    expect(labWorkTimingLabel({ kind: "due_today", days: 0 }, t)).toBe("Due today");
    expect(labWorkTimingLabel({ kind: "due_in", days: 1 }, t)).toBe("Due in 1 day");
    expect(labWorkTimingLabel({ kind: "due_in", days: 4 }, t)).toBe("Due in 4 days");
  });

  it("describes received cases as on time or late", () => {
    expect(labWorkTimingLabel({ kind: "on_time", days: 0 }, t)).toBe("On time");
    expect(labWorkTimingLabel({ kind: "late", days: 1 }, t)).toBe("1 day late");
    expect(labWorkTimingLabel({ kind: "late", days: 3 }, t)).toBe("3 days late");
  });

  it("returns nothing for cancelled cases", () => {
    expect(labWorkTimingLabel({ kind: null, days: null }, t)).toBeNull();
  });
});
