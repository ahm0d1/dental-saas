import { afterEach, describe, expect, it, vi } from "vitest";
import { filenameFromContentDisposition, platformApi, platformToken, PlatformApiError } from "./api";

function blobResponse(header: string | null, blob = new Blob(["{}"], { type: "application/json" })) {
  return {
    ok: true,
    status: 200,
    headers: { get: (name: string) => (name.toLowerCase() === "content-disposition" ? header : null) },
    blob: async () => blob,
    json: async () => ({}),
  };
}

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("filenameFromContentDisposition", () => {
  it("reads a quoted filename, an unquoted filename, and an encoded filename", () => {
    expect(filenameFromContentDisposition('attachment; filename="clinic-north-2026-11-08-080256.json"')).toBe(
      "clinic-north-2026-11-08-080256.json",
    );
    expect(filenameFromContentDisposition("attachment; filename=clinic-north.json")).toBe("clinic-north.json");
    expect(filenameFromContentDisposition("attachment; filename*=UTF-8''clinic%20north.json")).toBe("clinic north.json");
    expect(filenameFromContentDisposition(null)).toBeNull();
  });
});

describe("platformApi.exportClinic", () => {
  it("sends the admin token and returns the file named in Content-Disposition", async () => {
    platformToken.set("admin-token");
    const blob = new Blob(['{"meta":{}}'], { type: "application/json" });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer admin-token");
      expect(headers.Accept).toBe("application/json");
      return blobResponse('attachment; filename="clinic-north-2026-11-08-080256.json"', blob);
    });
    vi.stubGlobal("fetch", fetchMock);

    const file = await platformApi.exportClinic("clinic-1");

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("http://127.0.0.1:8000/admin/clinics/clinic-1/export");
    expect(file.filename).toBe("clinic-north-2026-11-08-080256.json");
    expect(file.blob).toBe(blob);
    expect(sessionStorage.getItem("dental_platform_admin_token")).toBe("admin-token");
  });

  it("uses a fallback name when the header has no filename", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => blobResponse(null)));

    const file = await platformApi.exportClinic("clinic-1");

    expect(file.filename).toBe("clinic-export.json");
  });

  it("clears the admin token when the export is unauthorized", async () => {
    platformToken.set("admin-token");
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      status: 401,
      headers: { get: () => null },
      json: async () => ({ message: "Unauthenticated." }),
    })));

    const error = await platformApi.exportClinic("clinic-1").then(
      () => null,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(PlatformApiError);
    expect(error).toMatchObject({ message: "Unauthenticated.", status: 401 });
    expect(sessionStorage.getItem("dental_platform_admin_token")).toBeNull();
  });
});

describe("platformApi.deleteClinic", () => {
  it("sends the clinic name and admin password on DELETE", async () => {
    platformToken.set("admin-token");
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("DELETE");
      expect(init?.body).toBe(JSON.stringify({ confirm_name: "North Clinic", admin_password: "secret" }));
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer admin-token");
      expect(headers["Content-Type"]).toBe("application/json");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: "success",
          data: {
            counts: { users_deleted: 1, users_moved: 0, members_detached: 2, rows: { patients: 4 } },
            file_failures: ["xrays/clinic-1/a.jpg"],
          },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await platformApi.deleteClinic("clinic-1", { confirm_name: "North Clinic", admin_password: "secret" });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("http://127.0.0.1:8000/admin/clinics/clinic-1");
    expect(result.counts).toMatchObject({ users_deleted: 1, users_moved: 0, members_detached: 2, rows: { patients: 4 } });
    expect(result.file_failures).toEqual(["xrays/clinic-1/a.jpg"]);
  });

  it("keeps 422 field errors on the thrown error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      status: 422,
      json: async () => ({
        message: "The given data was invalid.",
        errors: { confirm_name: ["The clinic name does not match."], blockers: ["export_required"] },
      }),
    })));

    const error = await platformApi.deleteClinic("clinic-1", { confirm_name: "nope", admin_password: "x" }).then(
      () => null,
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(PlatformApiError);
    expect(error).toMatchObject({
      status: 422,
      errors: { confirm_name: ["The clinic name does not match."], blockers: ["export_required"] },
    });
  });
});
