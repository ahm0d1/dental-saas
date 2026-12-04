import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RecordCountModal } from "./RecordCountModal";

vi.mock("@/components/ui/modal", () => ({
  Modal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) =>
    isOpen ? <div>{children}</div> : null,
}));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    formatCurrency: (amount: string) => amount,
  }),
}));

describe("RecordCountModal", () => {
  afterEach(cleanup);

  it("shows the live difference and requires notes when it is not zero", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <RecordCountModal isOpen expectedCash="3150.00" onClose={() => undefined} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByRole("spinbutton", { name: "Counted cash" }), "3100");
    const difference = screen.getByTestId("count-difference");
    expect(difference).toHaveTextContent("-50.00");
    expect(difference).toHaveClass("text-rose-600");

    await user.click(screen.getByRole("button", { name: "Record cash count" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByText("Notes are required when the count differs from the expected cash."),
    ).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "Notes" }), "Short 50");
    await user.click(screen.getByRole("button", { name: "Record cash count" }));
    expect(onSubmit).toHaveBeenCalledWith({ counted_cash: "3100.00", notes: "Short 50" });
  });

  it("allows an exact count without notes", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <RecordCountModal isOpen expectedCash="3150.00" onClose={() => undefined} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByRole("spinbutton", { name: "Counted cash" }), "3150");
    const difference = screen.getByTestId("count-difference");
    expect(difference).toHaveTextContent("0.00");
    expect(difference).not.toHaveClass("text-rose-600");

    await user.click(screen.getByRole("button", { name: "Record cash count" }));
    expect(onSubmit).toHaveBeenCalledWith({ counted_cash: "3150.00", notes: undefined });
  });

  it("warns only when the day being counted is over", () => {
    const { unmount } = render(<RecordCountModal isOpen blind pastDay onClose={() => undefined} onSubmit={vi.fn()} />);
    expect(screen.getByTestId("past-day-count-warning")).toHaveTextContent(
      "This day is over. Enter the cash as it was at its close, without money paid in or taken out since.",
    );
    unmount();

    render(<RecordCountModal isOpen blind onClose={() => undefined} onSubmit={vi.fn()} />);
    expect(screen.queryByTestId("past-day-count-warning")).not.toBeInTheDocument();
  });

  it("submits a differing blind count without notes or a difference", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<RecordCountModal isOpen blind onClose={() => undefined} onSubmit={onSubmit} />);

    expect(screen.queryByText(/Expected cash/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("count-difference")).not.toBeInTheDocument();

    await user.type(screen.getByRole("spinbutton", { name: "Counted cash" }), "3100");
    await user.click(screen.getByRole("button", { name: "Record cash count" }));

    expect(onSubmit).toHaveBeenCalledWith({ counted_cash: "3100.00", notes: undefined });
  });
});
