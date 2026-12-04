export const FOCUS_REFRESH_INTERVAL_MS = 60_000;
export const FORBIDDEN_REFRESH_INTERVAL_MS = 30_000;

export function createThrottledRunner(intervalMs: number) {
  let lastRunAt = 0;

  return (run: () => void, now = Date.now()): boolean => {
    if (lastRunAt > 0 && now - lastRunAt < intervalMs) {
      return false;
    }
    lastRunAt = now;
    run();
    return true;
  };
}
