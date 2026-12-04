import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CloseDayModal } from "./CloseDayModal";

vi.mock("@/components/ui/modal", () => ({
  Modal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) =>
    isOpen ? <div>{children}</div> : null,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

describe("CloseDayModal", () => {
  afterEach(cleanup);

  it("requires a cash count before a blind close", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CloseDayModal isOpen blind onClose={() => undefined} onSubmit={onSubmit} />);

    expect(
      screen.getByText("Count the cash in the drawer, then close. New payments will go to the next day."),
    ).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Counted cash" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close day" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Count the cash to close the day.")).toBeInTheDocument();
  });

  it("accepts numbers only in the optional counted cash", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CloseDayModal isOpen expectedCash="150.00" onClose={() => undefined} onSubmit={onSubmit} />);

    const counted = screen.getByRole("spinbutton", { name: "Counted cash (optional)" });
    await user.type(counted, "abc-150x.5");
    expect(counted).toHaveValue(150.5);
  });

  it("submits a blind close with the counted cash", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CloseDayModal isOpen blind onClose={() => undefined} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("spinbutton", { name: "Counted cash" }), "150");
    await user.click(screen.getByRole("button", { name: "Close day" }));

    expect(onSubmit).toHaveBeenCalledWith({ counted_cash: "150.00", notes: undefined });
  });

  it("submits a non-blind close without a count", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CloseDayModal isOpen expectedCash="3150.00" onClose={() => undefined} onSubmit={onSubmit} />);

    expect(screen.getByText("New payments will go to the next day.")).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Counted cash (optional)" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close day" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].counted_cash).toBeUndefined();
  });
});
