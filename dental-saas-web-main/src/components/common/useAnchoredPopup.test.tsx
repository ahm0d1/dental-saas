import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAnchoredPopup } from "./useAnchoredPopup";

function Harness({
  closeOnTab,
  swallowOutsideClick,
  onOutsideClick,
}: {
  closeOnTab?: boolean;
  swallowOutsideClick?: boolean;
  onOutsideClick?: () => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  const placement = useAnchoredPopup({
    open,
    triggerRef,
    popupRef,
    onClose: () => setOpen(false),
    closeOnTab,
    swallowOutsideClick,
  });

  return (
    <>
      <button ref={triggerRef} type="button">
        trigger
      </button>
      <button type="button" onClick={onOutsideClick}>
        outside
      </button>
      {open && placement && typeof document !== "undefined"
        ? createPortal(
            <div ref={popupRef} data-anchored-popup="">
              <button type="button">inside</button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

describe("useAnchoredPopup", () => {
  afterEach(() => cleanup());

  it("keeps the popup open on Tab when closeOnTab is false", () => {
    render(<Harness closeOnTab={false} />);
    const inside = screen.getByRole("button", { name: "inside" });

    fireEvent.keyDown(inside, { key: "Tab" });
    expect(screen.getByRole("button", { name: "inside" })).toBeInTheDocument();

    fireEvent.keyDown(inside, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "inside" })).not.toBeInTheDocument();
  });

  it("lets the outside click through by default", async () => {
    const user = userEvent.setup();
    const onOutsideClick = vi.fn();
    render(<Harness onOutsideClick={onOutsideClick} />);

    await user.click(screen.getByRole("button", { name: "outside" }));

    expect(screen.queryByRole("button", { name: "inside" })).not.toBeInTheDocument();
    expect(onOutsideClick).toHaveBeenCalledTimes(1);
  });

  it("only closes on an outside click when swallowOutsideClick is set", async () => {
    const user = userEvent.setup();
    const onOutsideClick = vi.fn();
    render(<Harness swallowOutsideClick onOutsideClick={onOutsideClick} />);
    const outside = screen.getByRole("button", { name: "outside" });

    await user.click(outside);
    expect(screen.queryByRole("button", { name: "inside" })).not.toBeInTheDocument();
    expect(onOutsideClick).not.toHaveBeenCalled();

    await user.click(outside);
    expect(onOutsideClick).toHaveBeenCalledTimes(1);
  });
});
