import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { WaitlistTable } from "./WaitlistTable";
import { WaitlistEntry } from "../types";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/icons", () => ({
  PencilIcon: (props: React.SVGProps<SVGSVGElement>) => <svg {...props} />,
  TrashBinIcon: (props: React.SVGProps<SVGSVGElement>) => <svg {...props} />,
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en" as const,
    formatDateTime: (value: string) => value,
  }),
  useCan: () => false,
}));

const entry: WaitlistEntry = {
  id: "entry-1",
  patient: {
    id: "patient-1",
    full_name: "Nada Hassan",
    phone: "01000000000",
    date_of_birth: "1990-01-01",
    age: 36,
  },
  preferred_doctor: { id: "doctor-1", name: "Dr. Omar" },
  treatment: {
    id: "service-1",
    name_ar: "كشف",
    name_en: "Checkup",
    estimated_duration_minutes: 30,
  },
  date_from: "2026-11-02",
  date_to: null,
  time_from: "10:00",
  time_to: "15:00",
  duration_minutes: 30,
  status: "waiting",
  is_expired: false,
  appointment_id: null,
  notes: "Mornings",
  created_at: "2026-10-31T08:00:00.000Z",
};

describe("WaitlistTable", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the date range and the time window", () => {
    render(
      <WaitlistTable
        entries={[entry]}
        meta={{ current_page: 1, last_page: 1, per_page: 15, total: 1 }}
        onPageChange={vi.fn()}
        onPerPageChange={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    expect(screen.getByText("Nada Hassan")).toBeInTheDocument();
    expect(screen.getByText("Dates")).toBeInTheDocument();
    expect(screen.getByText("From Nov 2, 2026")).toBeInTheDocument();
    expect(screen.getByText("10:00 AM–03:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Checkup")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("flags an expired entry", () => {
    render(
      <WaitlistTable
        entries={[{ ...entry, date_to: "2026-11-05", is_expired: true }]}
        meta={{ current_page: 1, last_page: 1, per_page: 15, total: 1 }}
        onPageChange={vi.fn()}
        onPerPageChange={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    expect(screen.getByText("Expired")).toBeInTheDocument();
  });
});
