import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCashOutCheck } from "./useCashOutCheck";

const state = vi.hoisted(() => ({ history: true, status: vi.fn(() => Promise.resolve({ cash_on_hand: "500.00" })) }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    formatCurrency: (value: string) => `EGP ${value}`,
  }),
  useCan: (action?: string) => (action === "treasury:history" ? state.history : false),
}));

vi.mock("../api/treasuryApi", () => ({ treasuryApi: { status: state.status } }));

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

let check: ReturnType<typeof useCashOutCheck>["check"];

function Harness() {
  const result = useCashOutCheck(true);
  check = result.check;
  return <>{result.dialog}</>;
}

describe("useCashOutCheck", () => {
  afterEach(() => {
    state.history = true;
    state.status.mockClear();
  });

  it("asks before cash out above the drawer and passes amounts within it", async () => {
    const user = userEvent.setup();
    render(<Harness />, { wrapper });
    await waitFor(() => expect(state.status).toHaveBeenCalled());

    await expect(check("500.00")).resolves.toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Retries until the drawer status has loaded; only then does the check open the dialog.
    let answer: Promise<boolean> | undefined;
    await waitFor(() => {
      act(() => {
        answer = check("600.00");
      });
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("This is more than the cash the drawer should hold now (EGP 500.00). Record it anyway?"),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await expect(answer).resolves.toBe(false);
  });

  it("never asks or loads the status for someone without treasury history", async () => {
    state.history = false;
    const { result } = renderHook(() => useCashOutCheck(true), { wrapper });

    await expect(result.current.check("99999.00")).resolves.toBe(true);
    expect(state.status).not.toHaveBeenCalled();
  });
});
