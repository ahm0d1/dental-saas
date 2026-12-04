import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("token=secret-token&email=owner%40clinic.test"),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/icons", () => ({ ChevronLeftIcon: () => null, EyeCloseIcon: () => null, EyeIcon: () => null }));

import ResetPasswordForm from "./ResetPasswordForm";

describe("ResetPasswordForm", () => {
  it("keeps the email from the link but removes the token from the address bar", () => {
    window.history.pushState(null, "", "/reset-password?token=secret-token&email=owner%40clinic.test");

    render(<ResetPasswordForm />);

    expect(window.location.search).toBe("");
    expect(window.location.pathname).toBe("/reset-password");
    expect(screen.getByDisplayValue("owner@clinic.test")).toBeInTheDocument();
  });
});
