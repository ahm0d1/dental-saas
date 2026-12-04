import { describe, expect, it } from "vitest";
import { resolvePageTitle } from "./pageTitles";

describe("resolvePageTitle", () => {
  it("uses the brand only on the home page", () => {
    expect(resolvePageTitle("/")).toBeNull();
  });

  it("matches specific routes before their parents", () => {
    expect(resolvePageTitle("/patients/new")?.key).toBe("patients.createTitle");
    expect(resolvePageTitle("/patients/12/edit")?.key).toBe("patients.editTitle");
    expect(resolvePageTitle("/patients/12/odontogram")?.key).toBe("nav.odontogram");
    expect(resolvePageTitle("/patients/12")?.key).toBe("patientProfile.title");
    expect(resolvePageTitle("/patients/")?.key).toBe("nav.patients");
    expect(resolvePageTitle("/admin/clinics/3")?.key).toBe("platformAdmin.clinics");
  });

  it("leaves the public portals to their own metadata", () => {
    expect(resolvePageTitle("/book/smile-clinic")).toBeUndefined();
    expect(resolvePageTitle("/manage/abc")).toBeUndefined();
  });
});
