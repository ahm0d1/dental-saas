import { describe, expect, it } from "vitest";
import { canViewDashboardFinancials, canViewInventoryAlerts, hasPermission } from "./permissions";
import { UserRole } from "@/types";

const roles: UserRole[] = ["owner", "doctor", "receptionist"];

describe("inventory permission matrix", () => {
  const matrix = {
    view: { owner: true, doctor: true, receptionist: true },
    create: { owner: true, doctor: false, receptionist: false },
    transact: { owner: true, doctor: true, receptionist: true },
    restore: { owner: true, doctor: false, receptionist: false },
    alerts: { owner: true, doctor: false, receptionist: true },
  };

  roles.forEach((role) => {
    it(`${role} inventory:view`, () => {
      expect(hasPermission(role, "inventory:view")).toBe(matrix.view[role]);
    });
    it(`${role} inventory:create`, () => {
      expect(hasPermission(role, "inventory:create")).toBe(matrix.create[role]);
    });
    it(`${role} inventory:transact`, () => {
      expect(hasPermission(role, "inventory:transact")).toBe(matrix.transact[role]);
    });
    it(`${role} inventory:restore`, () => {
      expect(hasPermission(role, "inventory:restore")).toBe(matrix.restore[role]);
    });
    it(`${role} inventory:alerts`, () => {
      expect(hasPermission(role, "inventory:alerts")).toBe(matrix.alerts[role]);
    });
  });
});

describe("canViewInventoryAlerts", () => {
  it("uses granted permissions over role defaults", () => {
    expect(canViewInventoryAlerts("doctor", { "inventory:alerts": true })).toBe(true);
    expect(canViewInventoryAlerts("receptionist", { "inventory:alerts": false })).toBe(false);
  });

  it("falls back to role baseline", () => {
    expect(canViewInventoryAlerts("receptionist")).toBe(true);
    expect(canViewInventoryAlerts("doctor")).toBe(false);
    expect(canViewInventoryAlerts(null)).toBe(false);
  });
});

describe("canViewDashboardFinancials", () => {
  it("follows dashboard:financials baseline by role", () => {
    expect(canViewDashboardFinancials("owner")).toBe(true);
    expect(canViewDashboardFinancials("receptionist")).toBe(false);
    expect(canViewDashboardFinancials("doctor")).toBe(false);
  });

  it("uses granted permissions over role defaults", () => {
    expect(canViewDashboardFinancials("doctor", { "dashboard:financials": true })).toBe(true);
    expect(canViewDashboardFinancials("receptionist", { "dashboard:financials": false })).toBe(false);
  });
});

describe("expense and clinic permission matrix", () => {
  it("matches backend baseline for financial keys", () => {
    expect(hasPermission("owner", "expense:view")).toBe(true);
    expect(hasPermission("owner", "expense:create")).toBe(true);
    expect(hasPermission("owner", "clinic:branding")).toBe(true);
    expect(hasPermission("receptionist", "expense:view")).toBe(true);
    expect(hasPermission("receptionist", "expense:create")).toBe(false);
    expect(hasPermission("owner", "payment:deduct")).toBe(true);
    expect(hasPermission("receptionist", "payment:deduct")).toBe(false);
    expect(hasPermission("owner", "invoiceItem:void")).toBe(true);
    expect(hasPermission("doctor", "invoiceItem:void")).toBe(false);
    expect(hasPermission("owner", "invoiceItem:repriceDone")).toBe(true);
    expect(hasPermission("receptionist", "invoiceItem:repriceDone")).toBe(false);
    expect(hasPermission("doctor", "invoice:refund")).toBe(true);
    expect(hasPermission("receptionist", "invoice:refund")).toBe(false);
    expect(hasPermission("receptionist", "clinic:branding")).toBe(false);
    expect(hasPermission("doctor", "expense:view")).toBe(false);
    expect(hasPermission("doctor", "dashboard:financials")).toBe(false);
    expect(hasPermission("receptionist", "dashboard:financials")).toBe(false);
  });

  it("keeps treatment:view for all roles", () => {
    for (const role of roles) {
      expect(hasPermission(role, "treatment:view")).toBe(true);
    }
  });
});

describe("treatment:change_price", () => {
  it("follows role baseline when granted is absent", () => {
    expect(hasPermission("owner", "treatment:change_price")).toBe(true);
    expect(hasPermission("doctor", "treatment:change_price")).toBe(true);
    expect(hasPermission("receptionist", "treatment:change_price")).toBe(false);
  });

  it("uses granted permissions over role defaults", () => {
    expect(
      hasPermission("receptionist", "treatment:change_price", { "treatment:change_price": true })
    ).toBe(true);
    expect(hasPermission("doctor", "treatment:change_price", { "treatment:change_price": false })).toBe(
      false
    );
  });
});
