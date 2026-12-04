import { afterEach, describe, expect, it, vi } from "vitest";
import { platformApi, platformToken } from "./api";
import { ClinicUsage } from "./types";

const row: ClinicUsage = {
  tenant_id: "clinic-1",
  last_activity_at: null,
  active_users_count: 0,
  counts_7d: { appointments: 0, patients: 1, invoices: 0, payments: 0, patient_treatments: 0 },
  counts_30d: { appointments: 2, patients: 1, invoices: 0, payments: 0, patient_treatments: 0 },
};

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("platformApi.clinicsUsage", () => {
  it("reads the usage rows from GET /admin/clinics/usage", async () => {
    platformToken.set("admin-token");
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer admin-token");
      expect(String(input)).toBe("http://127.0.0.1:8000/admin/clinics/usage");
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "success", data: [row] }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(platformApi.clinicsUsage()).resolves.toEqual([row]);
  });
});
