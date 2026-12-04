import { describe, expect, it } from "vitest";
import { ODONTOGRAM_STATE_VISUALS, odontogramStateSwatch } from "./odontogramStateVisuals";

describe("odontogramStateVisuals", () => {
  const states = ["none", "planned", "in_progress", "done"] as const;

  it("maps each server state to a distinct fill color", () => {
    const fills = states.map((state) => ODONTOGRAM_STATE_VISUALS[state].fill);
    expect(new Set(fills).size).toBe(states.length);
  });

  it("does not define a missing treatment state", () => {
    expect("missing" in ODONTOGRAM_STATE_VISUALS).toBe(false);
  });

  it("falls back to none for undefined state", () => {
    expect(odontogramStateSwatch(undefined)).toEqual(ODONTOGRAM_STATE_VISUALS.none);
  });

  it("returns the swatch for known states", () => {
    expect(odontogramStateSwatch("in_progress").labelKey).toBe("in_progress");
  });
});
