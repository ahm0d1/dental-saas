import { describe, expect, it } from "vitest";
import { getEnumLabel } from "./enums";

describe("payment method labels", () => {
  it("renders every method in English and Arabic", () => {
    expect(getEnumLabel("paymentMethod", "cash", "en")).toBe("Cash");
    expect(getEnumLabel("paymentMethod", "card", "en")).toBe("Card");
    expect(getEnumLabel("paymentMethod", "instapay", "en")).toBe("InstaPay");
    expect(getEnumLabel("paymentMethod", "wallet", "en")).toBe("Mobile wallet");
    expect(getEnumLabel("paymentMethod", "transfer", "en")).toBe("Bank transfer");
    expect(getEnumLabel("paymentMethod", "other", "en")).toBe("Other");

    expect(getEnumLabel("paymentMethod", "cash", "ar")).toBe("نقداً");
    expect(getEnumLabel("paymentMethod", "card", "ar")).toBe("بطاقة بنكية");
    expect(getEnumLabel("paymentMethod", "instapay", "ar")).toBe("إنستاباي");
    expect(getEnumLabel("paymentMethod", "wallet", "ar")).toBe("محفظة إلكترونية");
    expect(getEnumLabel("paymentMethod", "transfer", "ar")).toBe("تحويل بنكي");
    expect(getEnumLabel("paymentMethod", "other", "ar")).toBe("أخرى");
  });
});
