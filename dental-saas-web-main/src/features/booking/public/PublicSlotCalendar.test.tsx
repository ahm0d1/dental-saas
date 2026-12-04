import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PublicSlotCalendar } from "./PublicSlotCalendar";

vi.mock("@/features/appointments/components/CalendarToolbar", () => ({
  CalendarToolbar: ({ tabs }: { tabs: { id: string; label: string }[] }) => (
    <div>
      {tabs.map((tab) => (
        <button key={tab.id} type="button">
          {tab.label}
        </button>
      ))}
      <button type="button">Today</button>
    </div>
  ),
}));

describe("PublicSlotCalendar", () => {
  afterEach(() => {
    cleanup();
  });

  it("keeps a date and open times, without a weekly view, service, price, or visit type", () => {
    render(
      <PublicSlotCalendar
        title="Smile"
        slots={[
          {
            doctor_public_id: "doctor-1",
            doctor_name: "Dr Sara",
            start_at: "2027-03-03T09:00:00.000Z",
          },
        ]}
        doctors={[{ public_id: "doctor-1", name: "Dr Sara" }]}
        timezone="Africa/Cairo"
        lang="en"
        currentDate={new Date("2027-03-03T09:00:00.000Z")}
        onCurrentDateChange={() => undefined}
        onSelect={() => undefined}
      />
    );

    expect(screen.getByRole("button", { name: "Today" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Weekly" })).toBeNull();
    expect(screen.queryByRole("button", { name: "أسبوعي" })).toBeNull();
    expect(screen.queryByText(/service/i)).toBeNull();
    expect(screen.queryByText(/price/i)).toBeNull();
    expect(screen.queryByText(/visit type/i)).toBeNull();
    expect(screen.getAllByText("Dr Sara").length).toBeGreaterThan(0);
  });
});
