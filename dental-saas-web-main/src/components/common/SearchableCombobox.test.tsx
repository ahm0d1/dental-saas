import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
