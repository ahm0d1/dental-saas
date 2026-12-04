import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider } from "@/context/ToastContext";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { ClinicSummary, ClinicUsage, ClinicUsageCounts } from "@/features/platform-admin/types";
import { formatWhen } from "@/features/platform-admin/ui";
import ClinicsPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) =>
      React.createElement("a", { href, className }, children),
  };
});

vi.mock("@/features/platform-admin/api", () => ({
  platformApi: {
    clinics: vi.fn(),
    clinicsUsage: vi.fn(),
    createClinic: vi.fn(),
  },
  PlatformApiError: class PlatformApiError extends Error {
    status: number;
    errors?: Record<string, string[]>;

    constructor(message: string, status: number, errors?: Record<string, string[]>) {
      super(message);
      this.status = status;
      if (errors) this.errors = errors;
    }
  },
}));

const emptyCounts: ClinicUsageCounts = {
  appointments: 0,
  patients: 0,
  invoices: 0,
  payments: 0,
  patient_treatments: 0,
};

function clinic(id: string, name: string): ClinicSummary {
  return {
    id,
    name,
    subdomain: id,
    locale: "en",
    status: "active",
    is_suspended: false,
    suspended_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: null,
    last_activity_at: null,
    last_exported_at: null,
    deletion: { allowed: false, blockers: ["not_suspended"], deletable_at: null },
    counts: { members: 4, active_members: 3, active_owners: 1, doctors: 2, inactive_memberships: 0 },
    issues: [],
  };
}

function usage(tenantId: string, overrides: Partial<ClinicUsage> = {}): ClinicUsage {
  return {
    tenant_id: tenantId,
    last_activity_at: null,
    active_users_count: 0,
    counts_7d: emptyCounts,
    counts_30d: emptyCounts,
    ...overrides,
  };
}

function renderPage(locale: "en" | "ar" = "en") {
  localStorage.setItem("dental_app_locale", locale);
  return render(
    <LocaleProvider>
      <ToastProvider>
        <ClinicsPage />
      </ToastProvider>
    </LocaleProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("clinic usage columns", () => {
  it("starts the usage request without waiting for the clinic list", async () => {
    vi.mocked(platformApi.clinics).mockReturnValue(new Promise(() => undefined));
    vi.mocked(platformApi.clinicsUsage).mockResolvedValue([]);

    renderPage();

    await waitFor(() => expect(platformApi.clinicsUsage).toHaveBeenCalled());
    expect(platformApi.clinics).toHaveBeenCalled();
  });

  it("merges usage by tenant id and keeps the clinic list order", async () => {
    const seenAt = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    vi.mocked(platformApi.clinics).mockResolvedValue({
      items: [clinic("quiet", "Quiet Clinic"), clinic("busy", "Busy Clinic")],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 2 },
    });
    vi.mocked(platformApi.clinicsUsage).mockResolvedValue([
      usage("busy", {
        last_activity_at: seenAt,
        active_users_count: 3,
        counts_7d: { ...emptyCounts, appointments: 1, patients: 0 },
        counts_30d: { ...emptyCounts, appointments: 11, patients: 6 },
      }),
      usage("quiet"),
    ]);

    renderPage();

    expect(await screen.findByRole("link", { name: "Quiet Clinic" })).toBeInTheDocument();
    const rows = screen.getAllByRole("row");
    const quiet = rows[1];
    const busy = rows[2];
    expect(within(quiet).getByRole("link", { name: "Quiet Clinic" })).toBeInTheDocument();
    expect(within(busy).getByRole("link", { name: "Busy Clinic" })).toBeInTheDocument();
    expect(within(quiet).getByText("Never")).toBeInTheDocument();
    expect(within(busy).getByText("5 days ago")).toHaveAttribute("title", formatWhen(seenAt, "en"));
    expect(screen.queryByText("Could not load usage data.")).not.toBeInTheDocument();
    expect(within(busy).getByText("3 / 4")).toBeInTheDocument();
    expect(within(busy).getByText("11")).toBeInTheDocument();
    expect(within(busy).getByText("7d: 1")).toBeInTheDocument();
    expect(within(quiet).getByText("0 / 4")).toBeInTheDocument();
    expect(within(quiet).getByText("7d: 0")).toBeInTheDocument();
  });

  it("still lists clinics when usage fails", async () => {
    vi.mocked(platformApi.clinics).mockResolvedValue({
      items: [clinic("quiet", "Quiet Clinic")],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 1 },
    });
    vi.mocked(platformApi.clinicsUsage).mockRejectedValue(new PlatformApiError("Usage unavailable.", 500));

    renderPage();

    const row = (await screen.findByRole("link", { name: "Quiet Clinic" })).closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).queryByText("Never")).not.toBeInTheDocument();
    expect(within(row as HTMLElement).getAllByText("—")).toHaveLength(3);
    const warning = screen.getByRole("status");
    expect(warning).toHaveTextContent("Could not load usage data.");
    expect(within(warning).getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(warning.compareDocumentPosition(screen.getByRole("table")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Last activity" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Active users (30d) / members" })).toBeInTheDocument();
  });

  it("fills the usage cells after retry", async () => {
    const seenAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    vi.mocked(platformApi.clinics).mockResolvedValue({
      items: [clinic("quiet", "Quiet Clinic")],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 1 },
    });
    vi.mocked(platformApi.clinicsUsage)
      .mockRejectedValueOnce(new PlatformApiError("Usage unavailable.", 500))
      .mockResolvedValueOnce([
        usage("quiet", {
          last_activity_at: seenAt,
          active_users_count: 8,
          counts_7d: { ...emptyCounts, appointments: 2, patients: 1 },
          counts_30d: { ...emptyCounts, appointments: 9, patients: 3 },
        }),
      ]);

    renderPage();

    const retry = await screen.findByRole("button", { name: "Retry" });
    const clinicCalls = vi.mocked(platformApi.clinics).mock.calls.length;
    const usageCalls = vi.mocked(platformApi.clinicsUsage).mock.calls.length;

    fireEvent.click(retry);

    expect(await screen.findByText("2 hours ago")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    const row = screen.getByRole("link", { name: "Quiet Clinic" }).closest("tr") as HTMLElement;
    expect(within(row).getByText("8 / 4")).toBeInTheDocument();
    expect(within(row).getByText("9")).toBeInTheDocument();
    expect(within(row).getByText("7d: 2")).toBeInTheDocument();
    expect(platformApi.clinics).toHaveBeenCalledTimes(clinicCalls);
    expect(platformApi.clinicsUsage).toHaveBeenCalledTimes(usageCalls + 1);
  });

  it("translates usage columns and relative time for the active locale", async () => {
    const seenAt = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    vi.mocked(platformApi.clinics).mockResolvedValue({
      items: [clinic("quiet", "Quiet Clinic"), clinic("busy", "Busy Clinic")],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 2 },
    });
    vi.mocked(platformApi.clinicsUsage).mockResolvedValue([
      usage("busy", {
        last_activity_at: seenAt,
        active_users_count: 3,
        counts_7d: { ...emptyCounts, appointments: 1, patients: 0 },
        counts_30d: { ...emptyCounts, appointments: 11, patients: 6 },
      }),
      usage("quiet"),
    ]);

    renderPage("ar");

    expect(await screen.findByRole("columnheader", { name: "آخر نشاط" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "المستخدمين النشطين (30 يوم) / الأعضاء" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "المواعيد (30 يوم)" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "تنبيهات" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "المرضى الجدد (30 يوم)" })).not.toBeInTheDocument();
    expect(screen.getByText("لا يوجد نشاط")).toBeInTheDocument();
    const relative = new Intl.RelativeTimeFormat("ar", { numeric: "auto" }).format(-5, "day");
    expect(screen.getByText(relative)).toHaveAttribute("title", formatWhen(seenAt, "ar"));
    expect(screen.getByText("آخر 7 أيام: 1")).toBeInTheDocument();
    expect(screen.getAllByText("آخر 7 أيام: 0").length).toBeGreaterThan(0);
  });
});

describe("clinic id field", () => {
  it("lowercases the clinic id as it is typed and shows a 422 under the field", async () => {
    vi.mocked(platformApi.clinics).mockReturnValue(new Promise(() => undefined));
    vi.mocked(platformApi.clinicsUsage).mockReturnValue(new Promise(() => undefined));
    vi.mocked(platformApi.createClinic).mockRejectedValue(new PlatformApiError(
      "The given data was invalid.",
      422,
      { subdomain: ["The clinic id has already been taken."] },
    ));

    renderPage();

    expect(screen.queryByRole("textbox", { name: "Clinic ID" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add clinic" }));
    expect(await screen.findByText("Lowercase letters, numbers and - only, e.g. dr-ayman")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Clinic name" }), { target: { value: "Ayman Clinic" } });
    const clinicId = screen.getByRole("textbox", { name: "Clinic ID" });
    fireEvent.change(clinicId, { target: { value: "DR-Ayman" } });
    expect(clinicId).toHaveValue("dr-ayman");

    fireEvent.click(screen.getByRole("button", { name: "Create clinic" }));

    expect(await screen.findByText("The clinic id has already been taken.")).toBeInTheDocument();
    expect(clinicId.parentElement).toHaveTextContent("The clinic id has already been taken.");
    expect(platformApi.createClinic).toHaveBeenCalledWith({
      name: "Ayman Clinic",
      subdomain: "dr-ayman",
      locale: "ar",
    });
  });
});

describe("clinic list columns", () => {
  it("shows alerts by worst severity and drops the old columns", async () => {
    const flagged = {
      ...clinic("flagged", "Flagged Clinic"),
      issues: [
        { code: "no_doctors", severity: "warning", message: "No doctors." },
        { code: "no_active_owner", severity: "critical", message: "No active owner." },
      ],
    };
    vi.mocked(platformApi.clinics).mockResolvedValue({
      items: [flagged, clinic("calm", "Calm Clinic")],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 2 },
    });
    vi.mocked(platformApi.clinicsUsage).mockResolvedValue([usage("flagged"), usage("calm")]);

    renderPage();

    const flaggedRow = (await screen.findByRole("link", { name: "Flagged Clinic" })).closest("tr") as HTMLElement;
    const calmRow = screen.getByRole("link", { name: "Calm Clinic" }).closest("tr") as HTMLElement;
    expect(within(flaggedRow).getByText("2 alerts")).toBeInTheDocument();
    expect(within(calmRow).getByText("No alerts")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Alerts" })).toBeInTheDocument();
    for (const removed of ["Owners", "Doctors", "Members", "Created", "Patients (30d)"]) {
      expect(screen.queryByRole("columnheader", { name: removed })).not.toBeInTheDocument();
    }
  });
});
