import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { platformApi, PlatformApiError } from "./api";
import { PlatformAdminApp } from "./PlatformAdminApp";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ replace }),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) =>
      React.createElement("a", { href, className }, children),
  };
});

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

function httpResult(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  replace.mockClear();
  vi.unstubAllGlobals();
});

describe("PlatformAdminApp session expiry", () => {
  it("a failed call after me() removes the token and leaves the shell", async () => {
    sessionStorage.setItem("dental_platform_admin_token", "admin-token");
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/me")) {
        return httpResult(200, { data: { id: "1", name: "Ada", email: "ada@example.com" } });
      }
      return httpResult(401, { message: "Unauthenticated." });
    }));

    render(
      <LocaleProvider>
        <ThemeProvider>
          <PlatformAdminApp>
            <p>Dashboard body</p>
          </PlatformAdminApp>
        </ThemeProvider>
      </LocaleProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Super Admin" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clinics" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Users" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Audit logs" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Memberships" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Roles" })).not.toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();

    await expect(platformApi.dashboard()).rejects.toBeInstanceOf(PlatformApiError);

    expect(sessionStorage.getItem("dental_platform_admin_token")).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Super Admin" })).not.toBeInTheDocument();
    });
    expect(screen.queryByText("Dashboard body")).not.toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/admin/login");
  });
});
