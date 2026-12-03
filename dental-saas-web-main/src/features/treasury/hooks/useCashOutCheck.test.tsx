import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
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

describe("useCashOutCheck", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    state.history = true;
    state.status.mockClear();
  });

  it("asks before cash out above the drawer and passes amounts within it", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { result } = renderHook(() => useCashOutCheck(true), { wrapper });
    await waitFor(() => expect(state.status).toHaveBeenCalled());
    await waitFor(() => expect(result.current("600.00")).toBe(false));

    expect(confirm).toHaveBeenCalledWith(
      "This is more than the cash the drawer should hold now (EGP 500.00). Record it anyway?",
    );
    confirm.mockClear();
    expect(result.current("500.00")).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("never asks or loads the status for someone without treasury history", () => {
    state.history = false;
    const confirm = vi.spyOn(window, "confirm");
    const { result } = renderHook(() => useCashOutCheck(true), { wrapper });

    expect(result.current("99999.00")).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(state.status).not.toHaveBeenCalled();
  });
});
