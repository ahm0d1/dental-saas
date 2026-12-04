import { describe, expect, it } from "vitest";
import {
  formatPiasters,
  moneySign,
  parsePiasters,
  parseTreasuryAmount,
  sanitizeMoneyInput,
  subtractMoney,
  sumMoney,
} from "./money";

describe("treasury money", () => {
  it("parses two-decimal strings into integer piasters", () => {
    expect(parsePiasters("1500.50")).toBe(150050);
    expect(parsePiasters("1500")).toBe(150000);
    expect(parsePiasters("-50.00")).toBe(-5000);
    expect(parsePiasters("0.10")).toBe(10);
  });

  it("rejects exponents and more than two decimals", () => {
    expect(parsePiasters("10.005")).toBeNull();
    expect(parsePiasters("1e3")).toBeNull();
    expect(parsePiasters("")).toBeNull();
    expect(parseTreasuryAmount("10.005")).toBeNull();
    expect(parseTreasuryAmount("1e2", 1)).toBeNull();
  });

  it("adds tenths without binary float error", () => {
    expect(sumMoney(["0.10", "0.20"])).toBe("0.30");
    expect(sumMoney(["3000.00", "0.00"])).toBe("3000.00");
  });

  it("subtracts and formats a short count", () => {
    expect(subtractMoney("3100.00", "3150.00")).toBe("-50.00");
    expect(formatPiasters(-5000)).toBe("-50.00");
    expect(moneySign("-50.00")).toBe("negative");
    expect(moneySign("50.00")).toBe("positive");
    expect(moneySign("0.00")).toBe("zero");
  });

  it("accepts a grouped typed amount and enforces a minimum", () => {
    expect(parseTreasuryAmount("1,250.5", 1)).toBe(125050);
    expect(formatPiasters(125050)).toBe("1250.50");
    expect(parseTreasuryAmount("0", 1)).toBeNull();
    expect(parseTreasuryAmount("0", 0)).toBe(0);
    expect(parseTreasuryAmount("0.00", 0)).toBe(0);
  });
});

describe("sanitizeMoneyInput", () => {
  it("keeps digits and one decimal point", () => {
    expect(sanitizeMoneyInput("1250.75")).toBe("1250.75");
    expect(sanitizeMoneyInput("12.3.4")).toBe("12.34");
  });

  it("drops letters, signs, spaces and grouping commas", () => {
    expect(sanitizeMoneyInput("abc")).toBe("");
    expect(sanitizeMoneyInput("-1,250 EGP")).toBe("1250");
  });

  it("converts Arabic digits and the Arabic decimal separator", () => {
    expect(sanitizeMoneyInput("١٢٥٠٫٥")).toBe("1250.5");
    expect(sanitizeMoneyInput("۳۴")).toBe("34");
  });

  it("caps decimals at two and whole digits at eight", () => {
    expect(sanitizeMoneyInput("10.005")).toBe("10.00");
    expect(sanitizeMoneyInput("1234567890")).toBe("12345678");
  });

  it("starts a leading point with zero", () => {
    expect(sanitizeMoneyInput(".5")).toBe("0.5");
  });
});
