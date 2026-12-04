import { describe, expect, it, vi } from "vitest";
import { createThrottledRunner } from "./permissionRefresh";

describe("createThrottledRunner", () => {
  it("runs immediately then blocks until the interval elapses", () => {
    const run = vi.fn();
    const throttled = createThrottledRunner(60_000);
    let now = 1_000;

    expect(throttled(run, now)).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);

    expect(throttled(run, now + 30_000)).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);

    expect(throttled(run, now + 60_000)).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
