import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SelectMenu } from "./SelectMenu";

const options = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "transfer", label: "Transfer" },
];

function rect(partial: Partial<DOMRect>): DOMRect {
  return {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON() {
      return {};
    },
    ...partial,
  } as DOMRect;
}

describe("SelectMenu", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens a list and reports the chosen value", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SelectMenu aria-label="Method" value="cash" onChange={onChange} options={options} />);

    const trigger = screen.getByRole("combobox", { name: "Method" });
    expect(trigger).toHaveTextContent("Cash");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();

    await user.click(trigger);
    const card = screen.getByRole("option", { name: "Card" });
    expect(card).toHaveAttribute("data-value", "card");
    await user.click(card);

    expect(onChange).toHaveBeenCalledWith("card");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("selects with the keyboard and marks the selected row", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SelectMenu aria-label="Method" value="" placeholder="Choose" onChange={onChange} options={options} />);

    const trigger = screen.getByRole("combobox", { name: "Method" });
    expect(trigger).toHaveTextContent("Choose");
    trigger.focus();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith("cash");
  });

  it("shows a check on the selected option", async () => {
    const user = userEvent.setup();
    render(<SelectMenu aria-label="Method" value="card" onChange={vi.fn()} options={options} />);
    await user.click(screen.getByRole("combobox", { name: "Method" }));
    const selected = screen.getByRole("option", { name: "Card" });
    expect(selected).toHaveAttribute("aria-selected", "true");
    expect(selected.querySelector("svg")).not.toBeNull();
  });

  it("filters by a case-insensitive label includes", async () => {
    const user = userEvent.setup();
    const times = ["08:00 AM", "09:00 AM", "09:30 AM", "10:00 AM"].map((label) => ({
      value: label,
      label,
    }));
    render(<SelectMenu aria-label="Time" value="" onChange={vi.fn()} options={times} searchable />);

    await user.click(screen.getByRole("combobox", { name: "Time" }));
    await user.type(screen.getByRole("textbox", { name: "Search" }), "9");

    expect(screen.getByRole("option", { name: "09:00 AM" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "09:30 AM" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "08:00 AM" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "10:00 AM" })).not.toBeInTheDocument();
  });

  it("searches automatically when there are more than 8 options", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 9 }, (_, index) => ({ value: String(index), label: `Item ${index}` }));
    const { rerender } = render(<SelectMenu aria-label="Item" value="" onChange={vi.fn()} options={many} />);
    await user.click(screen.getByRole("combobox", { name: "Item" }));
    expect(screen.getByRole("textbox", { name: "Search" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    rerender(<SelectMenu aria-label="Item" value="" onChange={vi.fn()} options={many.slice(0, 8)} />);
    await user.click(screen.getByRole("combobox", { name: "Item" }));
    expect(screen.queryByRole("textbox", { name: "Search" })).not.toBeInTheDocument();
  });

  it("keeps an empty option selectable and uses placeholder only when nothing is selected", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SelectMenu
        aria-label="Doctor"
        value="ada"
        onChange={onChange}
        placeholder="Select"
        options={[
          { value: "", label: "All doctors" },
          { value: "ada", label: "Ada" },
        ]}
      />
    );
    expect(screen.getByRole("combobox", { name: "Doctor" })).toHaveTextContent("Ada");
    await user.click(screen.getByRole("combobox", { name: "Doctor" }));
    await user.click(screen.getByRole("option", { name: "All doctors" }));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("does not open or change while disabled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SelectMenu aria-label="Method" value="cash" onChange={onChange} options={options} disabled />);
    const trigger = screen.getByRole("combobox", { name: "Method" });
    expect(trigger).toBeDisabled();
    await user.click(trigger);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("blocks native submit until a required value is chosen", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const { container, rerender } = render(
      <form onSubmit={onSubmit}>
        <SelectMenu aria-label="Lab" required value="" onChange={vi.fn()} options={[{ value: "lab-1", label: "Lab 1" }]} />
        <button type="submit">Save</button>
      </form>
    );
    const form = container.querySelector("form");
    expect(form?.checkValidity()).toBe(false);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).not.toHaveBeenCalled();

    rerender(
      <form onSubmit={onSubmit}>
        <SelectMenu aria-label="Lab" required value="lab-1" onChange={vi.fn()} options={[{ value: "lab-1", label: "Lab 1" }]} />
        <button type="submit">Save</button>
      </form>
    );
    expect(form?.checkValidity()).toBe(true);
  });

  it("stores defaultValue internally until the parent remounts it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SelectMenu
        aria-label="Role"
        defaultValue="doctor"
        onChange={onChange}
        options={[
          { value: "doctor", label: "Doctor" },
          { value: "receptionist", label: "Receptionist" },
        ]}
      />
    );
    expect(screen.getByRole("combobox", { name: "Role" })).toHaveTextContent("Doctor");
    await user.click(screen.getByRole("combobox", { name: "Role" }));
    await user.click(screen.getByRole("option", { name: "Receptionist" }));
    expect(onChange).toHaveBeenCalledWith("receptionist");
    expect(screen.getByRole("combobox", { name: "Role" })).toHaveTextContent("Receptionist");
  });

  it("closes on outside click and on Escape without notifying a parent listener", async () => {
    const user = userEvent.setup();
    const onPanelKey = vi.fn();
    document.addEventListener("keydown", onPanelKey);
    render(<SelectMenu aria-label="Method" value="cash" onChange={vi.fn()} options={options} />);

    await user.click(screen.getByRole("combobox", { name: "Method" }));
    expect(screen.getByRole("option", { name: "Cash" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(onPanelKey).not.toHaveBeenCalled();

    await user.click(screen.getByRole("combobox", { name: "Method" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    document.removeEventListener("keydown", onPanelKey);
  });

  it("does not activate a control under the list when an option is clicked", async () => {
    const user = userEvent.setup();
    const onBackdrop = vi.fn();
    render(
      <div>
        <button type="button" onClick={onBackdrop}>
          Backdrop
        </button>
        <SelectMenu aria-label="Method" value="cash" onChange={vi.fn()} options={options} />
      </div>
    );
    await user.click(screen.getByRole("combobox", { name: "Method" }));
    await user.click(screen.getByRole("option", { name: "Card" }));
    expect(onBackdrop).not.toHaveBeenCalled();
  });

  it("puts dir on the text only, so the chevron stays with the page direction", async () => {
    const user = userEvent.setup();
    const times = Array.from({ length: 9 }, (_, index) => ({
      value: `0${index}:00`,
      label: `0${index}:00 AM`,
    }));
    render(<SelectMenu aria-label="Time" dir="ltr" value="00:00" onChange={vi.fn()} options={times} />);

    const trigger = screen.getByRole("combobox", { name: "Time" });
    expect(trigger).not.toHaveAttribute("dir");
    expect(trigger.querySelector("span")).toHaveAttribute("dir", "ltr");

    await user.click(trigger);
    expect(screen.getByRole("listbox", { name: "Time" })).not.toHaveAttribute("dir");
    expect(screen.getByRole("option", { name: "00:00 AM" }).querySelector("span")).toHaveAttribute("dir", "ltr");
    expect(screen.getByRole("textbox", { name: "Search" })).toHaveAttribute("dir", "ltr");
  });

  it("returns focus to the trigger when Tab is pressed in the search box", async () => {
    const user = userEvent.setup();
    const times = Array.from({ length: 9 }, (_, index) => ({
      value: `0${index}:00`,
      label: `0${index}:00 AM`,
    }));
    render(<SelectMenu aria-label="Time" value="" onChange={vi.fn()} options={times} />);

    const trigger = screen.getByRole("combobox", { name: "Time" });
    await user.click(trigger);
    const search = screen.getByRole("textbox", { name: "Search" });
    await waitFor(() => expect(search).toHaveFocus());

    await user.tab();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("opens upward when there is no room below the trigger", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("role") === "combobox") {
        return rect({ top: 700, bottom: 740, left: 16, right: 200, width: 184, height: 40, x: 16, y: 700 });
      }
      return rect({});
    });
    render(<SelectMenu aria-label="Method" value="cash" onChange={vi.fn()} options={options} />);
    await user.click(screen.getByRole("combobox", { name: "Method" }));
    expect(document.querySelector("[data-select-menu]")).toHaveAttribute("data-placement", "top");
  });
});
