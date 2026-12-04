import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DoctorSelect } from "./DoctorSelect";

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
vi.mock("@/icons", () => ({
  CloseLineIcon: () => <span data-testid="clear-icon" />,
  UserIcon: () => <span />,
}));
vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));
vi.mock("@/lib/api", () => ({
  apiCache: {
    getOrFetch: (_key: string, fetcher: () => Promise<unknown>) => fetcher(),
  },
}));
vi.mock("@/features/doctors/api/doctorsApi", () => ({
  doctorsApi: {
    getDoctors: () =>
      Promise.resolve([
        { id: "d1", name: "Ada" },
        { id: "d2", name: "Ben" },
      ]),
  },
}));

describe("DoctorSelect", () => {
  afterEach(() => cleanup());

  it("selects from a portaled list and ignores a press inside it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(<DoctorSelect value="" onChange={onChange} />);

    await user.click(screen.getByRole("combobox"));
    const ada = await screen.findByRole("option", { name: "Ada" });
    expect(container.contains(ada)).toBe(false);

    fireEvent.pointerDown(ada);
    expect(screen.getByRole("option", { name: "Ada" })).toBeInTheDocument();

    fireEvent.mouseDown(ada);
    expect(onChange).toHaveBeenCalledWith("d1");
  });

  it("closes on an outside press", async () => {
    const user = userEvent.setup();
    render(<DoctorSelect value="" onChange={vi.fn()} />);
    await user.click(screen.getByRole("combobox"));
    expect(await screen.findByRole("option", { name: "Ben" })).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("restores the selected doctor when Escape is pressed", async () => {
    const user = userEvent.setup();
    const onPanelKey = vi.fn();
    document.addEventListener("keydown", onPanelKey);
    render(<DoctorSelect value="d1" onChange={vi.fn()} />);

    const combo = screen.getByRole("combobox");
    await user.click(combo);
    await screen.findByRole("option", { name: "Ada" });
    await user.clear(combo);
    await user.type(combo, "Be");
    expect(combo).toHaveValue("Be");

    await user.keyboard("{Escape}");
    expect(combo).toHaveValue("Ada");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    const escapeReachedPanel = onPanelKey.mock.calls.some((call) => call[0]?.key === "Escape");
    expect(escapeReachedPanel).toBe(false);
    document.removeEventListener("keydown", onPanelKey);
  });
});
