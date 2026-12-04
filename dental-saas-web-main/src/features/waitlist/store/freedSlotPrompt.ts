import { useSyncExternalStore } from "react";
import { FreedWaitlistSlot } from "../utils/freedSlot";

/**
 * The slot a cancelled, deleted or moved appointment just freed. The matches
 * prompt in the admin layout reads it, so it shows on any screen and stays
 * until reception books someone or closes it.
 */
let slot: FreedWaitlistSlot | null = null;
const listeners = new Set<() => void>();

function set(next: FreedWaitlistSlot | null) {
  slot = next;
  for (const listener of listeners) listener();
}

export function showWaitlistMatchesForSlot(next: FreedWaitlistSlot | null | undefined): void {
  if (!next) return;
  set(next);
}

export function closeWaitlistMatches(): void {
  set(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFreedWaitlistSlot(): FreedWaitlistSlot | null {
  return useSyncExternalStore(
    subscribe,
    () => slot,
    () => null
  );
}
