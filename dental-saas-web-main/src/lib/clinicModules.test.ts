import { describe, expect, it } from "vitest";
import { isModuleEnabled, moduleForPath } from "./clinicModules";

describe("clinic modules", () => {
  it("treats a missing list as every module on", () => {
    expect(isModuleEnabled(undefined, "inventory")).toBe(true);
    expect(isModuleEnabled(null, "inventory")).toBe(true);
    expect(isModuleEnabled(["inventory"], "inventory")).toBe(false);
    expect(isModuleEnabled(["inventory"], "labs")).toBe(true);
  });

  it("maps module pages and their sub-pages, and nothing else", () => {
    expect(moduleForPath("/inventory")).toBe("inventory");
    expect(moduleForPath("/lab-works/123")).toBe("labs");
    expect(moduleForPath("/medicines")).toBe("prescriptions");
    expect(moduleForPath("/booking-requests")).toBe("online_booking");
    expect(moduleForPath("/inventory-report")).toBeNull();
    expect(moduleForPath("/patients/1")).toBeNull();
    expect(moduleForPath(null)).toBeNull();
  });
});
