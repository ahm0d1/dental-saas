import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OwnerAttentionBanner } from "./OwnerAttentionBanner";
import { TreasuryStatus } from "../types";

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en" as const,
  }),
}));

function status(overrides: Partial<TreasuryStatus> = {}): TreasuryStatus {
  return {
    today: "2026-11-06",
    current_business_date: "2026-11-06",
    last_closed_date: "2026-11-03",
    timezone: "Africa/Cairo",
    working_hours_today: { is_open: true, open: "09:00", close: "21:00" },
    auto_close_at: null,
    reception_close_from: null,
    pending_count_dates: [],
    pending_handover: null,
    ...overrides,
  };
}

describe("OwnerAttentionBanner", () => {
  afterEach(cleanup);

  it("renders nothing when every group is empty", () => {
    const { container, rerender } = render(
      <OwnerAttentionBanner status={status()} onSelectDate={() => undefined} />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(
      <OwnerAttentionBanner status={status({ unreviewed_dates: [] })} onSelectDate={() => undefined} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows only the groups that have items and opens the chosen day", () => {
    const onSelectDate = vi.fn();
    const { rerender } = render(
      <OwnerAttentionBanner
        status={status({ pending_count_dates: ["2026-11-05"] })}
        onSelectDate={onSelectDate}
      />,
    );

    expect(screen.getByRole("heading", { name: "Needs your attention" })).toBeInTheDocument();
    expect(screen.getByText("Waiting for the cash count")).toBeInTheDocument();
    expect(screen.queryByText("Differences to review")).not.toBeInTheDocument();
    expect(screen.queryByText("Drawer hand-over not received yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nov 5, 2026" }));
    expect(onSelectDate).toHaveBeenCalledWith("2026-11-05");

    rerender(
      <OwnerAttentionBanner
        status={status({ unreviewed_dates: ["2026-11-04"] })}
        onSelectDate={onSelectDate}
      />,
    );
    expect(screen.queryByText("Waiting for the cash count")).not.toBeInTheDocument();
    expect(screen.getByText("Differences to review")).toBeInTheDocument();
    expect(screen.queryByText("Drawer hand-over not received yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nov 4, 2026" }));
    expect(onSelectDate).toHaveBeenCalledWith("2026-11-04");

    rerender(
      <OwnerAttentionBanner
        status={status({
          pending_handover: {
            id: "h-1",
            handed_by: { id: "u-2", name: "Nada" },
            handed_at: "2026-11-06T08:15:00Z",
          },
        })}
        onSelectDate={onSelectDate}
      />,
    );
    expect(screen.queryByText("Waiting for the cash count")).not.toBeInTheDocument();
    expect(screen.queryByText("Differences to review")).not.toBeInTheDocument();
    expect(screen.getByText("Drawer hand-over not received yet")).toBeInTheDocument();
    expect(screen.getByText("Nada handed over at 10:15 AM")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
