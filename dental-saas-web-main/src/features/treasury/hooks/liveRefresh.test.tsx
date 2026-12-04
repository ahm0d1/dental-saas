import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCashMovements } from "./useCashMovements";
import { useTreasuryDay } from "./useTreasuryDay";
import { useTreasuryStatus } from "./useTreasuryStatus";

const api = vi.hoisted(() => ({
  status: vi.fn(() => Promise.resolve({})),
  day: vi.fn(() => Promise.resolve({})),
  movements: vi.fn(() => Promise.resolve([])),
}));

vi.mock("../api/treasuryApi", () => ({ treasuryApi: api }));

function wrapper({ children }: { children: React.ReactNode }) {
  // Same defaults as the app: no refetch on focus unless a query asks for it.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function useTreasuryPage() {
  useTreasuryStatus();
  useTreasuryDay("2026-11-06");
  useCashMovements("2026-11-06");
}

describe("treasury live refresh", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("refetches the status, day and movements when the tab regains focus", async () => {
    const { unmount } = renderHook(useTreasuryPage, { wrapper });
    await waitFor(() => expect(api.movements).toHaveBeenCalledTimes(1));
    expect(api.status).toHaveBeenCalledTimes(1);
    expect(api.day).toHaveBeenCalledTimes(1);

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() => expect(api.status).toHaveBeenCalledTimes(2));
    expect(api.day).toHaveBeenCalledTimes(2);
    expect(api.movements).toHaveBeenCalledTimes(2);

    unmount();
    focusManager.setFocused(undefined);
  });

  it("refetches every minute", async () => {
    vi.useFakeTimers();
    renderHook(useTreasuryPage, { wrapper });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(api.status).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(api.status).toHaveBeenCalledTimes(2);
    expect(api.day).toHaveBeenCalledTimes(2);
    expect(api.movements).toHaveBeenCalledTimes(2);
  });
});
