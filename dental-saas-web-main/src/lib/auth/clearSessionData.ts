import type { QueryClient } from "@tanstack/react-query";
import { apiCache } from "@/lib/api";
import { resetBookingAlerts } from "@/features/booking/useBookingAlerts";
import { closeWaitlistMatches } from "@/features/waitlist/store/freedSlotPrompt";
import { closeWaitlistRequeuePrompt } from "@/features/waitlist/store/requeuePrompt";

/**
 * Drops everything the previous user loaded, so the next person who signs in
 * on the same tab (reception machines are shared) never sees it.
 * Query keys carry no user or clinic id, so the whole cache has to go.
 */
export function clearSessionData(queryClient: QueryClient): void {
  queryClient.clear();
  apiCache.invalidate();
  resetBookingAlerts();
  closeWaitlistMatches();
  closeWaitlistRequeuePrompt();
}
