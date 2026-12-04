import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WaitlistFilters } from "./WaitlistFilters";

vi.mock("@/hooks", () => ({
  useLocale: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
}));

vi.mock("@/icons", () => ({ SearchIcon: () => null }));

vi.mock("@/features/doctors/api/doctorsApi", () => ({
  doctorsApi: { getDoctors: () => Promise.resolve([]) },
}));

function renderFilters(overrides: Partial<React.ComponentProps<typeof WaitlistFilters>> = {}) {
  const props: React.ComponentProps<typeof WaitlistFilters> = {
    status: "waiting",
    doctorId: "",
    date: "",
    search: "",
    sort: "oldest",
    onStatusChange: vi.fn(),
    onDoctorChange: vi.fn(),
    onDateChange: vi.fn(),
    onSearchChange: vi.fn(),
    onSortChange: vi.fn(),
    ...overrides,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WaitlistFilters {...props} />
    </QueryClientProvider>
  );
  return props;
}

describe("WaitlistFilters", () => {
  afterEach(() => {
    cleanup();
  });

  it("offers every status including expired and all", async () => {
    const user = userEvent.setup();
    renderFilters();
    await user.click(screen.getByRole("combobox", { name: "Status" }));
    const options = within(screen.getByRole("listbox", { name: "Status" }))
      .getAllByRole("option")
      .map((option) => option.getAttribute("data-value"));

    expect(options).toEqual(["waiting", "expired", "booked", "removed", "all"]);
  });

  it("reports date and sort changes", async () => {
    const user = userEvent.setup();
    const props = renderFilters();

    fireEvent.change(screen.getByLabelText("Waiting on"), { target: { value: "2026-11-20" } });
    await user.click(screen.getByRole("combobox", { name: "Sort" }));
    await user.click(screen.getByRole("option", { name: "Soonest date" }));

    expect(props.onDateChange).toHaveBeenCalledWith("2026-11-20");
    expect(props.onSortChange).toHaveBeenCalledWith("date_from");
  });
});
