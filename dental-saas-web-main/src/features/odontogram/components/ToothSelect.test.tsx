import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToothSelect } from "./ToothSelect";

vi.mock("@/icons", () => ({
  SearchIcon: () => <span />,
  ChevronDownIcon: () => <span />,
  CloseLineIcon: () => <span data-testid="clear-icon" />,
}));
vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en" as const,
  }),
}));

function ControlledTooth() {
  const [value, setValue] = useState("");
  return <ToothSelect value={value} onChange={setValue} />;
}

describe("ToothSelect", () => {
  afterEach(() => cleanup());

  it("selects a tooth from a portaled list on mousedown", async () => {
    const user = userEvent.setup();
    const { container } = render(<ControlledTooth />);

    const trigger = screen.getByRole("button", { name: /Select tooth/i });
    await user.click(trigger);
    const tooth = screen.getByText("UR6");
    expect(container.contains(tooth)).toBe(false);

    fireEvent.pointerDown(tooth);
    expect(screen.getByPlaceholderText(/Search 1–8 or name/i)).toBeInTheDocument();

    fireEvent.mouseDown(tooth);
    expect(trigger).toHaveTextContent("UR6");
    expect(screen.queryByPlaceholderText(/Search 1–8 or name/i)).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("returns focus to the trigger when Escape is pressed in the search box", async () => {
    const user = userEvent.setup();
    const onPanelKey = vi.fn();
    document.addEventListener("keydown", onPanelKey);
    render(<ControlledTooth />);

    const trigger = screen.getByRole("button", { name: /Select tooth/i });
    await user.click(trigger);
    const search = screen.getByPlaceholderText(/Search 1–8 or name/i);
    expect(search).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(/Search 1–8 or name/i)).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    const escapeReachedPanel = onPanelKey.mock.calls.some((call) => call[0]?.key === "Escape");
    expect(escapeReachedPanel).toBe(false);
    document.removeEventListener("keydown", onPanelKey);
  });
});
