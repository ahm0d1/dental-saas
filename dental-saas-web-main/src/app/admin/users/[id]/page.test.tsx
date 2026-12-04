import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider } from "@/context/ToastContext";
import { ar } from "@/lib/i18n/dictionaries/ar";
import { platformApi } from "@/features/platform-admin/api";
import { MembershipRecord, PlatformUser } from "@/features/platform-admin/types";
import UserDetailPage from "./page";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "user-1" }),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) =>
      React.createElement("a", { href, className }, children),
  };
});

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/features/platform-admin/api", () => ({
  platformApi: {
    user: vi.fn(),
    restoreMembership: vi.fn(),
    addClinicMember: vi.fn(),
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

function membership(id: string, clinicName: string, active: boolean): MembershipRecord {
  return {
    id,
    is_active: active,
    roles: ["doctor"],
    effective_roles: ["doctor"],
    created_at: null,
    updated_at: null,
    user: {
      id: "user-1",
      name: "Nour Ali",
      email: "nour@example.com",
      is_active: true,
      account_role: "doctor",
      primary_clinic_id: "clinic-1",
    },
    clinic: { id: `clinic-${id}`, name: clinicName, subdomain: id, status: "active" },
  };
}

function user(memberships: MembershipRecord[]): PlatformUser {
  return {
    id: "user-1",
    name: "Nour Ali",
    email: "nour@example.com",
    phone: null,
    is_active: true,
    account_role: "doctor",
    primary_clinic_id: "clinic-1",
    locale: "en",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: null,
    last_activity_at: null,
    issues: [],
    memberships,
  };
}

function renderPage() {
  localStorage.setItem("dental_app_locale", "en");
  return render(
    <LocaleProvider>
      <ToastProvider>
        <UserDetailPage />
      </ToastProvider>
    </LocaleProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("revoked membership restore", () => {
  it("offers restore on the user page and keeps the label in both dictionaries", () => {
    expect(ar.platformAdmin.restore).toBe("استعادة");
  });

  it("restores a revoked membership from the user page", async () => {
    const revoked = membership("mem-revoked", "North Clinic", false);
    const active = membership("mem-active", "South Clinic", true);
    vi.mocked(platformApi.user)
      .mockResolvedValueOnce(user([active, revoked]))
      .mockResolvedValueOnce(user([active, { ...revoked, is_active: true }]));
    vi.mocked(platformApi.restoreMembership).mockResolvedValue({ ...revoked, is_active: true });

    renderPage();

    expect(await screen.findByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoke access" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Restore access to North Clinic?");

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(platformApi.restoreMembership).toHaveBeenCalledWith("mem-revoked"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Restore" })).not.toBeInTheDocument());
  });
});

describe("add a clinic role", () => {
  it("adds the role in the user's home clinic without a clinic search", async () => {
    const home = membership("1", "North Clinic", true);
    vi.mocked(platformApi.user).mockResolvedValue(user([home]));
    vi.mocked(platformApi.addClinicMember).mockResolvedValue(home);

    renderPage();

    expect(await screen.findByText("Add owner, doctor, or receptionist in this user's clinic. A doctor who works in another clinic needs a separate account there.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Search clinic")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Select a clinic")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add role" }));

    await waitFor(() => expect(platformApi.addClinicMember).toHaveBeenCalledWith("clinic-1", { user_id: "user-1", role: "doctor" }));
  });

  it("hides the form for a user without a home clinic", async () => {
    vi.mocked(platformApi.user).mockResolvedValue({ ...user([]), primary_clinic_id: null });

    renderPage();

    expect(await screen.findByText("This user has no home clinic.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add role" })).not.toBeInTheDocument();
  });

  it("keeps the new wording in both dictionaries", () => {
    expect(ar.platformAdmin.noHomeClinic).toBe("هذا المستخدم ليس له عيادة أساسية.");
    expect(ar.platformAdmin.roleAdded).toBe("أُضيف الدور.");
  });
});
