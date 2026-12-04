import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider } from "@/context/ToastContext";
import { ar } from "@/lib/i18n/dictionaries/ar";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { ClinicDeletion, ClinicSummary } from "@/features/platform-admin/types";
import ClinicDetailPage from "./page";

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "clinic-1" }),
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) =>
      React.createElement("a", { href, className }, children),
  };
});

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/features/platform-admin/PrescriptionTemplatePanel", () => ({
  PrescriptionTemplatePanel: () => null,
}));

vi.mock("@/features/platform-admin/SubscriptionPanel", async () => {
  const React = await import("react");
  return {
    SubscriptionPanel: ({ clinicId, activeUsers }: { clinicId: string; activeUsers: number }) =>
      React.createElement("p", null, `Subscription panel ${clinicId} ${activeUsers}`),
  };
});

vi.mock("@/features/platform-admin/api", () => ({
  platformApi: {
    clinic: vi.fn(),
    memberships: vi.fn(),
    exportClinic: vi.fn(),
    deleteClinic: vi.fn(),
    updateClinic: vi.fn(),
    users: vi.fn(),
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

function clinic(lastExportedAt: string | null, deletion?: ClinicDeletion): ClinicSummary {
  return {
    id: "clinic-1",
    name: "North Clinic",
    subdomain: "north",
    locale: "en",
    status: "active",
    is_suspended: false,
    suspended_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: null,
    last_activity_at: null,
    last_exported_at: lastExportedAt,
    deletion: deletion ?? { allowed: false, blockers: ["not_suspended"], deletable_at: null },
    counts: { members: 1, active_members: 1, active_owners: 1, doctors: 0, inactive_memberships: 0 },
    issues: [],
    owners: [],
  };
}

async function renderPage(tab?: string) {
  localStorage.setItem("dental_app_locale", "en");
  const view = render(
    <LocaleProvider>
      <ToastProvider>
        <ClinicDetailPage />
      </ToastProvider>
    </LocaleProvider>,
  );
  if (tab) fireEvent.click(await screen.findByRole("tab", { name: tab }));
  return view;
}

beforeEach(() => {
  routerPush.mockClear();
  vi.mocked(platformApi.memberships).mockResolvedValue({
    items: [],
    meta: { current_page: 1, last_page: 1, per_page: 10, total: 0 },
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:clinic-export");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("clinic export button", () => {
  it("downloads the blob under the header filename and refreshes the last export", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    let release: (file: { blob: Blob; filename: string }) => void = () => undefined;
    vi.mocked(platformApi.clinic)
      .mockResolvedValueOnce(clinic(null))
      .mockResolvedValueOnce(clinic("2026-11-08T08:02:56Z"));
    vi.mocked(platformApi.exportClinic).mockImplementation(
      () => new Promise((resolve) => {
        release = resolve;
      }),
    );

    await renderPage("Access & deletion");

    expect(await screen.findByText("Never exported")).toBeInTheDocument();
    expect(screen.getByText("This file contains patient data and must be kept safe.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Export clinic data" }));

    const pending = await screen.findByRole("button", { name: "Exporting..." });
    expect(pending).toBeDisabled();
    expect(pending.querySelector(".animate-spin")).not.toBeNull();

    release({ blob, filename: "clinic-north-2026-11-08-080256.json" });

    expect(await screen.findByText(/Last export:/)).toBeInTheDocument();
    expect(screen.queryByText("Never exported")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export clinic data" })).toBeEnabled();

    const anchor = vi.mocked(HTMLAnchorElement.prototype.click).mock.instances[0] as HTMLAnchorElement;
    expect(anchor.download).toBe("clinic-north-2026-11-08-080256.json");
    expect(anchor.href).toContain("blob:clinic-export");
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:clinic-export");
    expect(platformApi.exportClinic).toHaveBeenCalledWith("clinic-1");
  });

  it("shows the API error in a toast and leaves the last export unchanged", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null));
    vi.mocked(platformApi.exportClinic).mockRejectedValue(new PlatformApiError("Export denied.", 403));

    await renderPage("Access & deletion");

    fireEvent.click(await screen.findByRole("button", { name: "Export clinic data" }));

    expect(await screen.findByText("Export denied.")).toBeInTheDocument();
    expect(screen.getByText("Never exported")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Export clinic data" })).toBeEnabled();
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});

const allowedDeletion: ClinicDeletion = { allowed: true, blockers: [], deletable_at: null };

async function openDeleteModal() {
  fireEvent.click(await screen.findByRole("button", { name: "Delete clinic" }));
  return screen.findByRole("dialog");
}

describe("clinic delete danger zone", () => {
  it("uses the Arabic danger-zone wording", () => {
    expect(ar.platformAdmin.dangerZone).toBe("منطقة خطرة");
    expect(ar.platformAdmin.deleteBlockerNotSuspended).toBe("أوقفي العيادة أولاً");
    expect(ar.platformAdmin.deleteBlockerSuspendedRecently).toBe("متاح الحذف بعد {date}");
    expect(ar.platformAdmin.deleteBlockerExportRequired).toBe("لازم تصدير بيانات العيادة بعد الإيقاف وخلال آخر 24 ساعة");
    expect(ar.platformAdmin.deleteAcknowledge).toBe("أفهم أن الحذف نهائي");
  });

  it("disables delete when the clinic is not suspended", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null, {
      allowed: false,
      blockers: ["not_suspended"],
      deletable_at: null,
    }));

    await renderPage("Access & deletion");

    const zone = await screen.findByRole("region", { name: "Danger zone" });
    expect(within(zone).getByText("Deleting this clinic removes all of its data permanently and cannot be undone.")).toBeInTheDocument();
    expect(within(zone).getByText("Suspend the clinic first.")).toBeInTheDocument();
    expect(within(zone).getByRole("button", { name: "Delete clinic" })).toBeDisabled();
  });

  it("disables delete until the suspension waiting period ends", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null, {
      allowed: false,
      blockers: ["suspended_recently"],
      deletable_at: "2026-11-15T09:00:00Z",
    }));

    await renderPage("Access & deletion");

    const zone = await screen.findByRole("region", { name: "Danger zone" });
    expect(within(zone).getByText(/Deletion is available after /)).toBeInTheDocument();
    expect(within(zone).queryByText("{date}")).not.toBeInTheDocument();
    expect(within(zone).getByRole("button", { name: "Delete clinic" })).toBeDisabled();
  });

  it("disables delete until a recent export and points to the export panel above", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null, {
      allowed: false,
      blockers: ["export_required"],
      deletable_at: null,
    }));

    await renderPage("Access & deletion");

    const zone = await screen.findByRole("region", { name: "Danger zone" });
    expect(within(zone).getByText("Export the clinic data after it was suspended, and within the last 24 hours.")).toBeInTheDocument();
    expect(within(zone).getByText("Use the export button above, then come back here.")).toBeInTheDocument();
    expect(within(zone).queryByRole("button", { name: "Export clinic data" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export clinic data" })).toBeEnabled();
    expect(within(zone).getByRole("button", { name: "Delete clinic" })).toBeDisabled();
  });

  it("keeps confirm disabled until the clinic name matches and the acknowledgement is ticked", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic("2026-11-08T08:00:00Z", allowedDeletion));

    await renderPage("Access & deletion");

    const dialog = await openDeleteModal();
    expect(within(dialog).getByText("North Clinic")).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "Delete permanently" });
    expect(confirm).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("Type the clinic name"), { target: { value: "North Clinic" } });
    expect(confirm).toBeDisabled();

    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I understand this deletion is permanent." }));
    expect(confirm).toBeEnabled();

    fireEvent.change(within(dialog).getByLabelText("Type the clinic name"), { target: { value: "North" } });
    expect(confirm).toBeDisabled();
  });

  it("shows a summary toast, including file failures, and opens the clinics list", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic("2026-11-08T08:00:00Z", allowedDeletion));
    let release: (result: { counts: { users_deleted: number; users_moved: number; members_detached: number }; file_failures: string[] }) => void = () => undefined;
    vi.mocked(platformApi.deleteClinic).mockImplementation(
      () => new Promise((resolve) => {
        release = resolve;
      }),
    );

    await renderPage("Access & deletion");

    const dialog = await openDeleteModal();
    fireEvent.change(within(dialog).getByLabelText("Type the clinic name"), { target: { value: " North Clinic " } });
    fireEvent.change(within(dialog).getByLabelText("Admin password"), { target: { value: "secret" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I understand this deletion is permanent." }));
    const confirm = within(dialog).getByRole("button", { name: "Delete permanently" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    const pending = await within(dialog).findByRole("button", { name: "Deleting..." });
    expect(pending).toBeDisabled();

    release({
      counts: { users_deleted: 2, users_moved: 0, members_detached: 2 },
      file_failures: ["xrays/clinic-1/a.jpg"],
    });

    expect(await screen.findByText("Clinic deleted. 2 accounts removed, 0 moved, and 2 memberships detached. Some files could not be removed: xrays/clinic-1/a.jpg.")).toBeInTheDocument();
    expect(platformApi.deleteClinic).toHaveBeenCalledTimes(1);
    expect(platformApi.deleteClinic).toHaveBeenCalledWith("clinic-1", {
      confirm_name: "North Clinic",
      admin_password: "secret",
    });
    expect(routerPush).toHaveBeenCalledWith("/admin/clinics");
  });

  it("shows 422 field errors in the modal and stays on the clinic", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic("2026-11-08T08:00:00Z", allowedDeletion));
    vi.mocked(platformApi.deleteClinic).mockRejectedValue(new PlatformApiError("The given data was invalid.", 422, {
      confirm_name: ["The clinic name does not match."],
      admin_password: ["The password is incorrect."],
      blockers: ["not_suspended"],
    }));

    await renderPage("Access & deletion");

    const dialog = await openDeleteModal();
    fireEvent.change(within(dialog).getByLabelText("Type the clinic name"), { target: { value: "North Clinic" } });
    fireEvent.change(within(dialog).getByLabelText("Admin password"), { target: { value: "wrong" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I understand this deletion is permanent." }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    expect(await within(dialog).findByText("The clinic name does not match.")).toBeInTheDocument();
    expect(within(dialog).getByText("The password is incorrect.")).toBeInTheDocument();
    expect(within(dialog).getByText("Suspend the clinic first.")).toBeInTheDocument();
    expect(routerPush).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Delete permanently" })).toBeEnabled();
  });
});

describe("clinic id settings", () => {
  it("shows the hint and a 422 error under the field", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null));
    vi.mocked(platformApi.updateClinic).mockRejectedValue(new PlatformApiError(
      "The given data was invalid.",
      422,
      { subdomain: ["Use lowercase letters, numbers, and dashes only."] },
    ));

    await renderPage("Settings");

    const clinicId = await screen.findByRole("textbox", { name: "Clinic ID" });
    expect(clinicId).toHaveValue("north");
    expect(screen.getByText("Lowercase letters, numbers and - only, e.g. dr-ayman")).toBeInTheDocument();

    fireEvent.change(clinicId, { target: { value: "North Clinic" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Use lowercase letters, numbers, and dashes only.")).toBeInTheDocument();
    expect(clinicId.parentElement).toHaveTextContent("Use lowercase letters, numbers, and dashes only.");
    expect(platformApi.updateClinic).toHaveBeenCalledWith("clinic-1", {
      name: "North Clinic",
      locale: "en",
      subdomain: "North Clinic",
    });
  });
});

describe("clinic tabs", () => {
  it("opens on the overview and keeps the danger zone in its own tab", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null));

    await renderPage();

    expect(await screen.findByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Membership")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Danger zone" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save settings" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Access & deletion" }));

    expect(screen.getByRole("tab", { name: "Access & deletion" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Danger zone" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Export clinic data" })).toHaveLength(1);
    expect(screen.queryByText("Membership")).not.toBeInTheDocument();
  });

  it("shows members and settings in their tabs", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null));

    await renderPage("Members");

    expect(screen.getByText("Add an owner or role")).toBeInTheDocument();
    expect(screen.getByText("This clinic has no members.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Settings" }));

    expect(screen.getByRole("button", { name: "Save settings" })).toBeInTheDocument();
    expect(screen.queryByText("Add an owner or role")).not.toBeInTheDocument();
  });

  it("passes the clinic and its active members to the subscription tab", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null));

    await renderPage("Subscription");

    expect(screen.getByText("Subscription panel clinic-1 1")).toBeInTheDocument();
  });
});

describe("add role to an existing user", () => {
  it("only searches this clinic's users", async () => {
    vi.mocked(platformApi.clinic).mockResolvedValue(clinic(null));
    vi.mocked(platformApi.users).mockResolvedValue({
      items: [],
      meta: { current_page: 1, last_page: 1, per_page: 8, total: 0 },
    });

    await renderPage("Members");
    fireEvent.change(await screen.findByLabelText("Search an existing user"), { target: { value: "Nour" } });

    await waitFor(() => expect(platformApi.users).toHaveBeenCalledWith({ search: "Nour", clinic_id: "clinic-1", per_page: 8 }));
  });
});
