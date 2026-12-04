import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { ReviewDifferenceModal } from "./ReviewDifferenceModal";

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

describe("ReviewDifferenceModal", () => {
  afterEach(cleanup);

  it("sends the trimmed note", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ReviewDifferenceModal isOpen onClose={() => undefined} onSubmit={onSubmit} />);

    await user.type(screen.getByRole("textbox", { name: "Review note (optional)" }), "  Checked  ");
    await user.click(screen.getByRole("button", { name: "Mark as reviewed" }));

    expect(onSubmit).toHaveBeenCalledWith("Checked");
  });

  it("sends no note when the field is blank", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ReviewDifferenceModal isOpen onClose={() => undefined} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Mark as reviewed" }));

    expect(onSubmit).toHaveBeenCalledWith(undefined);
  });

  it("shows errors.review as the general error", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError("The given data was invalid.", 422, {
        review: ["This difference was already reviewed."],
      }),
    );
    render(<ReviewDifferenceModal isOpen onClose={() => undefined} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Mark as reviewed" }));

    expect(await screen.findByText("This difference was already reviewed.")).toBeInTheDocument();
    expect(screen.queryByText("The given data was invalid.")).not.toBeInTheDocument();
  });
});
