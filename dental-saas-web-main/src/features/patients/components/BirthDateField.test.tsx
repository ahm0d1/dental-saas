import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BirthDateField } from "./BirthDateField";

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
    locale: "en",
  }),
}));

vi.mock("@/icons", () => ({
  CalenderIcon: () => <span data-testid="calendar-icon" />,
}));

function ControlledBirthField({ initial = "" }: { initial?: string }) {
  const [value, setValue] = React.useState(initial);
  return <BirthDateField label="DOB" value={value} onChange={setValue} />;
}

afterEach(() => cleanup());

describe("BirthDateField", () => {
  it("defaults to age mode with years input", () => {
    render(<ControlledBirthField />);
    expect(screen.getByPlaceholderText("Years")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("DD")).not.toBeInTheDocument();
  });

  it("reveals months when years under 3", () => {
    render(<ControlledBirthField />);
    fireEvent.change(screen.getByPlaceholderText("Years"), { target: { value: "2" } });
    expect(screen.getByPlaceholderText("Months")).toBeInTheDocument();
  });

  it("switches to typed DOB and back preserving value", async () => {
    const user = userEvent.setup();
    render(<ControlledBirthField initial="2021-10-09" />);
    await user.click(screen.getByRole("button", { name: "Know the date of birth?" }));
    expect(screen.getByLabelText("Select date of birth")).toHaveValue("2021-10-09");
    await user.click(screen.getByRole("button", { name: "Use age instead" }));
    expect(screen.getByPlaceholderText("Years")).not.toHaveValue("");
  });
});
