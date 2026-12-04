import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SearchableCombobox } from "@/components/common/SearchableCombobox";

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));
vi.mock("@/icons", () => ({ CloseLineIcon: () => <span data-testid="clear-icon" /> }));
vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));

type Item = { id: string; label: string };

const options: Item[] = [
  { id: "a", label: "Alpha Service" },
  { id: "b", label: "Bravo Service" },
  { id: "c", label: "Charlie Service" },
];

function renderCombobox(props: Partial<React.ComponentProps<typeof SearchableCombobox<Item>>> = {}) {
  const onChange = vi.fn();
  const view = render(
    <SearchableCombobox<Item>
      value={props.value ?? ""}
      onChange={onChange}
      options={options}
      getOptionValue={(item) => item.id}
      getOptionLabel={(item) => item.label}
      ariaLabel="Pick item"
      placeholder="Search items"
      emptyMessage="No items"
      {...props}
    />
  );
  return { onChange, ...view };
}

describe("SearchableCombobox", () => {
  afterEach(() => cleanup());

  it("filters options when typing", async () => {
    const user = userEvent.setup();
    renderCombobox();
    const combo = screen.getByRole("combobox", { name: /Pick item/i });
    await user.click(combo);
    await user.type(combo, "Brav");
    await waitFor(() => expect(screen.getByRole("option", { name: /Bravo Service/i })).toBeInTheDocument());
    expect(screen.queryByRole("option", { name: /Alpha Service/i })).not.toBeInTheDocument();
  });

  it("selects with ArrowDown and Enter", async () => {
    const user = userEvent.setup();
    const { onChange } = renderCombobox();
    const combo = screen.getByRole("combobox", { name: /Pick item/i });
    await user.click(combo);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith("a", options[0]);
  });

  it("restores the selected label on Escape and leaves the panel open", async () => {
    const user = userEvent.setup();
    const onPanelKey = vi.fn();
    document.addEventListener("keydown", onPanelKey);
    renderCombobox({ value: "a" });

    const combo = screen.getByRole("combobox", { name: /Pick item/i });
    await user.click(combo);
    await user.clear(combo);
    await user.type(combo, "Brav");
    expect(combo).toHaveValue("Brav");

    await user.keyboard("{Escape}");
    expect(combo).toHaveValue("Alpha Service");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    const escapeReachedPanel = onPanelKey.mock.calls.some((call) => call[0]?.key === "Escape");
    expect(escapeReachedPanel).toBe(false);
    document.removeEventListener("keydown", onPanelKey);
  });

  it("closes on an outside press and stays open on a press inside the list", async () => {
    const user = userEvent.setup();
    const { container } = renderCombobox();
    await user.click(screen.getByRole("combobox", { name: /Pick item/i }));

    const list = screen.getByRole("listbox", { name: "Pick item" });
    expect(container.contains(list)).toBe(false);

    fireEvent.pointerDown(list);
    expect(screen.getByRole("listbox", { name: "Pick item" })).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    renderCombobox();
    const combo = screen.getByRole("combobox", { name: /Pick item/i });
    await user.click(combo);
    expect(screen.getByRole("option", { name: /Alpha Service/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("option", { name: /Alpha Service/i })).not.toBeInTheDocument());
  });

  it("clears value when clearable", async () => {
    const user = userEvent.setup();
    const { onChange } = renderCombobox({ value: "a", clearable: true });
    await user.click(screen.getByTitle(/Clear/i));
    expect(onChange).toHaveBeenCalledWith("", null);
  });

  it("shows empty state when filter matches nothing", async () => {
    const user = userEvent.setup();
    renderCombobox();
    const combo = screen.getByRole("combobox", { name: /Pick item/i });
    await user.click(combo);
    await user.type(combo, "zzzzz");
    expect(screen.getByText(/No items/i)).toBeInTheDocument();
  });

  it("blocks selection when disabled", async () => {
    const user = userEvent.setup();
    const { onChange } = renderCombobox({ disabled: true });
    const combo = screen.getByRole("combobox", { name: /Pick item/i });
    expect(combo).toBeDisabled();
    await user.click(combo);
    expect(screen.queryByRole("option", { name: /Alpha Service/i })).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
