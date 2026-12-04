import { describe, expect, it } from "vitest";
import { parseMoneyInput, snapMoneyAmount } from "./moneyInput";

describe("moneyInput", () => {
  it("parseMoneyInput handles decimals and commas", () => {
    expect(parseMoneyInput("12.5")).toBe(12.5);
    expect(parseMoneyInput("1,250.75")).toBe(1250.75);
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("abc")).toBeNull();
  });

  it("snapMoneyAmount rounds to two decimals and rejects invalid", () => {
    expect(snapMoneyAmount(10.126)).toBe(10.13);
    expect(snapMoneyAmount("2.5")).toBe(2.5);
    expect(snapMoneyAmount("bad")).toBe(0);
  });
});
