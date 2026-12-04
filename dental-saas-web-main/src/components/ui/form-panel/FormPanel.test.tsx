import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormPanel } from "./FormPanel";
import { resetFormPanelsForTests } from "./store";

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

function Host() {
  const [nested, setNested] = useState(false);
  return (
    <>
      <FormPanel isOpen title="Schedule appointment" onClose={() => undefined} width={560}>
        <button type="button" onClick={() => setNested(true)}>
          Add patient
        </button>
        <input aria-label="Notes" defaultValue="keep me" />
      </FormPanel>
      <FormPanel isOpen={nested} title="Register patient" onClose={() => setNested(false)} width={440}>
        <p>Patient form</p>
      </FormPanel>
    </>
  );
}

describe("FormPanel", () => {
  afterEach(() => {
    cleanup();
    resetFormPanelsForTests();
    document.body.style.overflow = "";
  });

  it("opens a nested panel beside the one already open and keeps its draft", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    render(<Host />);

    const notes = screen.getByLabelText("Notes");
    await user.type(notes, " today");
    await user.click(screen.getByRole("button", { name: "Add patient" }));

    const panels = document.querySelectorAll<HTMLElement>("[data-form-panel]");
    expect(panels).toHaveLength(2);
    expect(panels[0].dataset.mode).toBe("side");
    expect(panels[1].dataset.mode).toBe("side");
    expect(panels[0].style.insetInlineEnd).toBe("16px");
    expect(panels[0].style.top).toBe("16px");
    expect(panels[0].style.bottom).toBe("16px");
    expect(panels[1].style.top).toBe("16px");
    expect(panels[1].style.bottom).toBe("16px");
    expect(Number.parseFloat(panels[1].style.insetInlineEnd)).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Schedule appointment" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Register patient" })).toBeInTheDocument();
    expect(notes).toHaveValue("keep me today");

    await user.click(screen.getAllByRole("button", { name: "Close modal" })[1]);
    expect(document.querySelectorAll("[data-form-panel]")).toHaveLength(1);
    expect(screen.getByLabelText("Notes")).toHaveValue("keep me today");
  });

  it("stacks on a narrow screen and offers a way back to the previous panel", async () => {
    setViewport(780);
    const user = userEvent.setup();
    render(<Host />);

    await user.click(screen.getByRole("button", { name: "Add patient" }));

    const panels = document.querySelectorAll<HTMLElement>("[data-form-panel]");
    expect(panels).toHaveLength(2);
    expect(panels[0].dataset.mode).toBe("stack");
    expect(panels[1].dataset.mode).toBe("stack");
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(document.querySelectorAll("[data-form-panel]")).toHaveLength(1);
    expect(screen.getByLabelText("Notes")).toHaveValue("keep me");
  });
});
