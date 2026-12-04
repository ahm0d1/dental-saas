"use client";

import { useEffect, useState } from "react";
import { BookingAlerts, bookingRequestsApi } from "./api/bookingRequestsApi";

type Listener = (data: BookingAlerts | null) => void;

let current: BookingAlerts | null = null;
const listeners = new Set<Listener>();
let timer: number | null = null;
let inflight: Promise<void> | null = null;
// Bumped on sign-out so a request started by the previous user is ignored.
let generation = 0;

function emit(): void {
  listeners.forEach((listener) => listener(current));
}

export function refreshBookingAlerts(): Promise<void> {
  if (inflight) return inflight;
  const requestGeneration = generation;
  const request = bookingRequestsApi
    .alerts()
    .then((data) => {
      if (requestGeneration !== generation) return;
      current = data;
      emit();
    })
    .catch(() => undefined)
    .finally(() => {
      if (inflight === request) inflight = null;
    });
  inflight = request;
  return request;
}

/** Forgets the previous user's alerts on sign-out. */
export function resetBookingAlerts(): void {
  generation += 1;
  inflight = null;
  current = null;
  emit();
}

export function markBookingAlertsRead(): Promise<void> {
  return bookingRequestsApi.markAlertsRead().then(() => refreshBookingAlerts());
}

export function useBookingAlerts(enabled: boolean): BookingAlerts | null {
  const [data, setData] = useState<BookingAlerts | null>(current);

  useEffect(() => {
    if (!enabled) return;
    listeners.add(setData);
    setData(current);
    void refreshBookingAlerts();
    if (timer === null) {
      timer = window.setInterval(() => {
        void refreshBookingAlerts();
      }, 15000);
    }
    return () => {
      listeners.delete(setData);
      if (listeners.size === 0 && timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
  }, [enabled]);

  return enabled ? data : null;
}
