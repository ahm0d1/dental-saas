import { describe, expect, it } from "vitest";
import { formatChartToothLabel, getChartToothNumber, getListedToothNumber, getToothCode, getToothLocationName } from "./toothNames";

describe("toothNames", () => {
  it("names primary molars in English and Arabic", () => {
    expect(getToothLocationName(54, "en")).toBe("Primary Upper Right First Molar");
    expect(getToothLocationName("85", "en")).toBe("Primary Lower Right Second Molar");
    expect(getToothLocationName(54, "ar")).toBe("الضرس الأول اللبني العلوي الأيمن");
    expect(getToothLocationName("85", "ar")).toBe("الضرس الثاني اللبني السفلي الأيمن");
  });

  it("leaves permanent premolar and molar names unchanged", () => {
    expect(getToothLocationName(14, "en")).toBe("Upper Right First Premolar (Bicuspid)");
    expect(getToothLocationName(46, "en")).toBe("Lower Right First Molar");
    expect(getToothLocationName("14", "ar")).toBe("الضاحك الأول العلوي الأيمن");
    expect(getToothLocationName("46", "ar")).toBe("الرحى الأولى السفلية اليمنى");
  });

  it("gives permanent teeth a short quadrant code with the chart number", () => {
    expect(getToothCode(16)).toBe("UR6");
    expect(getToothCode("21")).toBe("UL1");
    expect(getToothCode(38)).toBe("LL8");
    expect(getToothCode(43)).toBe("LR3");
  });

  it("gives primary teeth the same quadrant code with their position", () => {
    expect(getToothCode(54)).toBe("UR4");
    expect(getToothCode(65)).toBe("UL5");
    expect(getToothCode(71)).toBe("LL1");
    expect(getToothCode("83")).toBe("LR3");
  });

  it("returns an unrecognized number unchanged", () => {
    expect(getToothCode("59")).toBe("59");
    expect(getToothCode("56")).toBe("56");
    expect(getToothCode("19")).toBe("19");
    expect(getToothCode("")).toBe("");
  });

  it("lists teeth by the short code in both languages and keeps the chart number per quadrant", () => {
    expect(getChartToothNumber(54)).toBe("4");
    expect(getListedToothNumber(54)).toBe("UR4p");
    expect(formatChartToothLabel("85")).toBe("LR5p");
    expect(formatChartToothLabel("59")).toBe("59");
    expect(formatChartToothLabel(14)).not.toBe(formatChartToothLabel(54));
    expect(formatChartToothLabel(14)).toBe("UR4");
    expect(formatChartToothLabel(46)).toBe("LR6");
  });

  it("uses the feminine primary adjective only on the unrecognized-tooth fallback", () => {
    expect(getToothLocationName("59", "ar")).toBe("سن 59 اللبنية");
    expect(getToothLocationName("59", "en")).toBe("Tooth #59");
  });
});
