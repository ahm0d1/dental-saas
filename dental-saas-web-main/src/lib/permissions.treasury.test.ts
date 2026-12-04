import { describe, expect, it } from "vitest";
import { hasPermission } from "./permissions";
import { UserRole } from "@/types";

const roles: UserRole[] = ["owner", "doctor", "receptionist"];

describe("treasury permission matrix", () => {
  const matrix = {
    "treasury:view": { owner: true, doctor: false, receptionist: true },
    "treasury:close": { owner: true, doctor: false, receptionist: true },
    "treasury:history": { owner: true, doctor: false, receptionist: false },
    "treasury:reopen": { owner: true, doctor: false, receptionist: false },
    "treasury:review": { owner: true, doctor: false, receptionist: false },
    "cashMovement:create": { owner: true, doctor: false, receptionist: true },
    "cashMovement:withdraw": { owner: true, doctor: false, receptionist: false },
  } as const;

  (Object.keys(matrix) as Array<keyof typeof matrix>).forEach((action) => {
    roles.forEach((role) => {
      it(`${role} ${action}`, () => {
        expect(hasPermission(role, action)).toBe(matrix[action][role]);
      });
    });
  });

  it("uses granted permissions over role defaults", () => {
    expect(hasPermission("doctor", "treasury:view", { "treasury:view": true })).toBe(true);
    expect(hasPermission("owner", "treasury:reopen", { "treasury:reopen": false })).toBe(false);
    expect(hasPermission("receptionist", "treasury:review", { "treasury:review": true })).toBe(true);
  });
});
