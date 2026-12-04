import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddressField } from "./AddressField";

const suggestions = ["Maadi, Cairo", "Nasr City, Cairo", "Dokki, Giza"];

function ControlledAddress() {
  const [value, setValue] = React.useState("");
  return <AddressField value={value} onChange={setValue} suggestions={suggestions} />;
}

afterEach(() => cleanup());

describe("AddressField", () => {
  it("shows the clinic's addresses on focus", async () => {
    const user = userEvent.setup();
    render(<ControlledAddress />);

    await user.click(screen.getByRole("combobox"));

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(suggestions);
  });

  it("filters while typing and fills the field when one is picked", async () => {
    const user = userEvent.setup();
    render(<ControlledAddress />);

    const input = screen.getByRole("combobox");
    await user.type(input, "cairo");
    expect(screen.getAllByRole("option")).toHaveLength(2);

    await user.click(screen.getByRole("option", { name: "Nasr City, Cairo" }));

    expect(input).toHaveValue("Nasr City, Cairo");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("selects on option mousedown before blur can close the list", async () => {
    const { container } = render(<ControlledAddress />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);

    const option = screen.getByRole("option", { name: "Nasr City, Cairo" });
    expect(container.contains(option)).toBe(false);

    fireEvent.pointerDown(option);
    expect(screen.getByRole("option", { name: "Nasr City, Cairo" })).toBeInTheDocument();

    fireEvent.mouseDown(option);
    expect(input).toHaveValue("Nasr City, Cairo");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("closes on an outside press", () => {
    render(<ControlledAddress />);
    fireEvent.focus(screen.getByRole("combobox"));
    expect(screen.getAllByRole("option")).toHaveLength(3);

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("keeps a new address the user typed", async () => {
    const user = userEvent.setup();
    render(<ControlledAddress />);

    const input = screen.getByRole("combobox");
    await user.type(input, "Zamalek");

    expect(input).toHaveValue("Zamalek");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("picks a suggestion with the keyboard", async () => {
    const user = userEvent.setup();
    render(<ControlledAddress />);

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    expect(input).toHaveValue("Nasr City, Cairo");
  });
});
