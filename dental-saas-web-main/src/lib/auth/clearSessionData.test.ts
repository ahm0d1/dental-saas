import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const alerts = vi.hoisted(() => ({ alerts: vi.fn(), markAlertsRead: vi.fn() }));
vi.mock("@/features/booking/api/bookingRequestsApi", () => ({ bookingRequestsApi: alerts }));

import { apiCache } from "@/lib/api";
import { clearSessionData } from "./clearSessionData";
import { refreshBookingAlerts, resetBookingAlerts, useBookingAlerts } from "@/features/booking/useBookingAlerts";
import { closeWaitlistMatches, showWaitlistMatchesForSlot, useFreedWaitlistSlot } from "@/features/waitlist/store/freedSlotPrompt";
import { closeWaitlistRequeuePrompt, showWaitlistRequeuePrompt } from "@/features/waitlist/store/requeuePrompt";
import { renderHook, act } from "@testing-library/react";
import type { FreedWaitlistSlot } from "@/features/waitlist/utils/freedSlot";
import type { WaitlistEntry } from "@/features/waitlist/types";

describe("clearSessionData", () => {
  beforeEach(() => {
    alerts.alerts.mockReset();
    resetBookingAlerts();
    closeWaitlistMatches();
    closeWaitlistRequeuePrompt();
  });

  it("drops the query cache, the api cache and the waitlist prompts", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["patients"], [{ id: "p-1" }]);
    const fetcher = vi.fn().mockResolvedValue("first");
    await apiCache.getOrFetch("patients:picker", fetcher);
    showWaitlistMatchesForSlot({ doctor_id: "d-1" } as unknown as FreedWaitlistSlot);
    showWaitlistRequeuePrompt({ id: "w-1" } as unknown as WaitlistEntry);
    const slot = renderHook(() => useFreedWaitlistSlot());
    expect(slot.result.current).not.toBeNull();

    act(() => clearSessionData(queryClient));

    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(slot.result.current).toBeNull();
    fetcher.mockResolvedValue("second");
    await expect(apiCache.getOrFetch("patients:picker", fetcher)).resolves.toBe("second");
  });

  it("ignores booking alerts that the previous user's request returns after sign-out", async () => {
    let resolveOld: (value: unknown) => void = () => undefined;
    alerts.alerts.mockReturnValueOnce(new Promise((resolve) => (resolveOld = resolve)));
    const hook = renderHook(() => useBookingAlerts(true));

    act(() => clearSessionData(new QueryClient()));
    await act(async () => {
      resolveOld({ unread: 5 });
      await Promise.resolve();
    });

    expect(hook.result.current).toBeNull();
    hook.unmount();
  });

  it("lets the next user's refresh fill the alerts again", async () => {
    alerts.alerts.mockResolvedValue({ unread: 2 });
    const hook = renderHook(() => useBookingAlerts(true));
    await act(async () => {
      await refreshBookingAlerts();
    });
    expect(hook.result.current).toEqual({ unread: 2 });
    hook.unmount();
  });
});
