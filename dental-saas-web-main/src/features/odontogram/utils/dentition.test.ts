import { describe, expect, it } from "vitest";
import primaryChart from "../config/extractedPrimaryTeeth.json";
import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  defaultDentition,
  isPrimaryTooth,
} from "./dentition";

describe("dentition", () => {
  it("lists every permanent and primary tooth once", () => {
    expect(PERMANENT_TEETH).toHaveLength(32);
    expect(new Set(PERMANENT_TEETH).size).toBe(32);
    expect(PRIMARY_TEETH).toEqual([
      "51",
      "52",
      "53",
      "54",
      "55",
      "61",
      "62",
      "63",
      "64",
      "65",
      "71",
      "72",
      "73",
      "74",
      "75",
      "81",
      "82",
      "83",
      "84",
      "85",
    ]);
  });

  it("treats a first digit of 5–8 as primary", () => {
    expect(isPrimaryTooth(54)).toBe(true);
    expect(isPrimaryTooth("85")).toBe(true);
    expect(isPrimaryTooth("61")).toBe(true);
    expect(isPrimaryTooth("14")).toBe(false);
    expect(isPrimaryTooth("46")).toBe(false);
    expect(isPrimaryTooth("")).toBe(false);
  });

  it("opens the primary chart only when age is under 13", () => {
    expect(defaultDentition(0)).toBe("primary");
    expect(defaultDentition(12)).toBe("primary");
    expect(defaultDentition(13)).toBe("permanent");
    expect(defaultDentition(40)).toBe("permanent");
    expect(defaultDentition(null)).toBe("permanent");
    expect(defaultDentition(undefined)).toBe("permanent");
  });

  it("matches the generated primary chart tooth for tooth", () => {
    expect(primaryChart.teeth.map((tooth) => tooth.number)).toEqual([...PRIMARY_TEETH]);
  });
});
