/**
 * Treasury data also changes outside this page (payments, a colleague's hand-over, the
 * automatic close), so the open day refreshes when the tab regains focus and every minute
 * while it is visible. React Query pauses the interval while the tab is hidden.
 */
export const TREASURY_LIVE_REFRESH = {
  refetchOnWindowFocus: true,
  refetchInterval: 60_000,
} as const;
