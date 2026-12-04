import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { HandoverCountModal } from "./HandoverCountModal";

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

describe("HandoverCountModal", () => {
  afterEach(cleanup);

  it("submits a hand-over count without notes and without a difference", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<HandoverCountModal isOpen mode="hand" onClose={() => undefined} onSubmit={onSubmit} />);

    expect(screen.getByText("Count the cash in the drawer and hand it over.")).toBeInTheDocument();
    expect(screen.queryByText(/Expected/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("count-difference")).not.toBeInTheDocument();

    await user.type(screen.getByRole("spinbutton", { name: "Counted cash" }), "680");
    await user.click(screen.getByRole("button", { name: "Hand over the drawer" }));

    expect(onSubmit).toHaveBeenCalledWith({ counted_cash: "680.00", notes: undefined });
  });

  it("accepts numbers only in the counted cash", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<HandoverCountModal isOpen mode="hand" onClose={() => undefined} onSubmit={onSubmit} />);

    const counted = screen.getByRole("spinbutton", { name: "Counted cash" });
    await user.type(counted, "abc");
    expect(counted).toHaveValue(null);

    await user.type(counted, "68e0+.5");
    expect(counted).toHaveValue(680.5);

    await user.click(screen.getByRole("button", { name: "Hand over the drawer" }));
    expect(onSubmit).toHaveBeenCalledWith({ counted_cash: "680.50", notes: undefined });
  });

  it("submits a receive count with notes", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<HandoverCountModal isOpen mode="receive" onClose={() => undefined} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("spinbutton", { name: "Counted cash" }), "680.5");
    await user.type(screen.getByRole("textbox", { name: "Notes" }), "Shift notes");
    await user.click(screen.getByRole("button", { name: "Receive the drawer" }));

    expect(onSubmit).toHaveBeenCalledWith({ counted_cash: "680.50", notes: "Shift notes" });
  });

  it("shows errors.handover inline and keeps the form open", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError("The given data was invalid.", 422, {
        handover: ["A hand-over is waiting to be received. The next person must receive it first."],
      }),
    );
    render(<HandoverCountModal isOpen mode="hand" onClose={() => undefined} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("spinbutton", { name: "Counted cash" }), "680");
    await user.click(screen.getByRole("button", { name: "Hand over the drawer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A hand-over is waiting to be received. The next person must receive it first.",
    );
    expect(screen.queryByText("The given data was invalid.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hand over the drawer" })).toBeEnabled();
  });
});
