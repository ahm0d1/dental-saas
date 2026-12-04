import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PhoneField } from "./PhoneField";

const mockGetPatients = vi.fn();

vi.mock("../api/patientsApi", () => ({
  patientsApi: {
    getPatients: (...args: unknown[]) => mockGetPatients(...args),
  },
}));

vi.mock("@/hooks", () => ({
  useLocale: () => ({ t: (_k: string, fb: string) => fb.replace("{name}", "Existing Patient") }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

function ControlledPhone() {
  const [value, setValue] = React.useState("");
  return <PhoneField label="Phone" value={value} onChange={setValue} required />;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PhoneField duplicate notice", () => {
  it("shows non-blocking notice on blur when match found", async () => {
    mockGetPatients.mockResolvedValue({
      items: [{ id: "p-99", full_name: "Existing Patient", phone: "01099998888" }],
      meta: { current_page: 1, last_page: 1, per_page: 5, total: 1 },
    });
    const user = userEvent.setup();
    render(<ControlledPhone />);
    const input = screen.getByRole("textbox");
    await user.type(input, "01099998888");
    await user.tab();
    await waitFor(() => {
      expect(screen.getByText(/A patient with this number exists/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Open file" })).toHaveAttribute("href", "/patients/p-99");
  });

  it("accepts digits only, up to 11", async () => {
    const user = userEvent.setup();
    render(<ControlledPhone />);
    const input = screen.getByRole("textbox");
    await user.type(input, "01a0123456789");
    expect(input).toHaveValue("01012345678");
    expect(input).toHaveAttribute("maxLength", "11");
  });
});
