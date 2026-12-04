import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickComboboxOption } from "@/test/pickComboboxOption";
import { AuditLogsTab } from "./AuditLogsTab";

const api = vi.hoisted(() => ({
  getAuditLogs: vi.fn(() =>
    Promise.resolve({
      items: [
        {
          id: "log-1",
          action: "created",
          auditable_type: "CashClosing",
          auditable_id: "closing-1",
          new_values: { expected_cash: "300.00" },
          user: null,
          created_at: "2026-11-06T19:30:00Z",
        },
      ],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 1 },
    }),
  ),
}));

vi.mock("../api/auditLogsApi", () => ({ auditLogsApi: api }));

vi.mock("@/icons", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/icons");
  return { ...actual, CalenderIcon: () => null, EyeIcon: () => null };
});

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    formatDateTime: (value: string) => value,
  }),
  // Plain state instead of URL query params.
  useTableFilters: <T extends Record<string, unknown>>(defaults: T) => {
    const [filters, setFilters] = useState(defaults);
    return {
      filters,
      setFilter: (key: keyof T, value: unknown) => setFilters((current) => ({ ...current, [key]: value })),
      resetFilters: () => setFilters(defaults),
    };
  },
}));

describe("AuditLogsTab", () => {
  afterEach(() => {
    cleanup();
    api.getAuditLogs.mockClear();
  });

  it("names treasury records and filters by the stored model class", async () => {
    render(<AuditLogsTab />);

    expect(await screen.findAllByText("Treasury day closing")).not.toHaveLength(0);
    expect(screen.getByText("System")).toBeInTheDocument();

    const user = userEvent.setup();
    await pickComboboxOption(user, /Resource/, "Treasury day closing");

    await waitFor(() => {
      expect(api.getAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({ auditable_type: "App\\Models\\CashClosing" }),
      );
    });
  });
});
