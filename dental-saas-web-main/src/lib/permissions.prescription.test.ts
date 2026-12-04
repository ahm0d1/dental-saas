import { describe, expect, it } from "vitest";
import { hasPermission } from "./permissions";
import { UserRole } from "@/types";

const roles: UserRole[] = ["owner", "doctor", "receptionist"];

describe("prescription permission matrix", () => {
  const matrix = {
    "prescription:view": { owner: true, doctor: true, receptionist: true },
    "prescription:write": { owner: true, doctor: true, receptionist: false },
    "medicine:manage": { owner: true, doctor: true, receptionist: false },
  } as const;

  (Object.keys(matrix) as Array<keyof typeof matrix>).forEach((action) => {
    roles.forEach((role) => {
      it(`${role} ${action}`, () => {
        expect(hasPermission(role, action)).toBe(matrix[action][role]);
      });
    });
  });

  it("uses granted permissions over role defaults", () => {
    expect(hasPermission("receptionist", "medicine:manage", { "medicine:manage": true })).toBe(true);
    expect(hasPermission("doctor", "prescription:write", { "prescription:write": false })).toBe(false);
  });
});
