import { useSyncExternalStore } from "react";
import { WaitlistEntry } from "../types";

/**
 * The waitlist entry a cancelled or deleted appointment put back to waiting.
 * Kept outside React so any screen that cancels or deletes can raise the
 * prompt, which is rendered once in the admin layout and survives navigation.
 * "editing" means reception chose to update the entry's dates.
 */
export interface WaitlistRequeueState {
  entry: WaitlistEntry | null;
  editing: boolean;
}

const EMPTY: WaitlistRequeueState = { entry: null, editing: false };

let state: WaitlistRequeueState = EMPTY;
const listeners = new Set<() => void>();

function set(next: WaitlistRequeueState) {
  state = next;
  for (const listener of listeners) listener();
}

export function showWaitlistRequeuePrompt(entry: WaitlistEntry | null | undefined): void {
  if (!entry) return;
  set({ entry, editing: false });
}

export function startWaitlistRequeueEditing(): void {
  if (state.entry) set({ entry: state.entry, editing: true });
}

export function closeWaitlistRequeuePrompt(): void {
  set(EMPTY);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useWaitlistRequeuePrompt(): WaitlistRequeueState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY
  );
}
