"use client";

import { useEffect, useRef, useState } from "react";
import { getEcho } from "@/lib/echo";

export type PatientCheckedInEvent = {
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  checked_in_at: string;
};

export type PatientReassignedEvent = {
  appointment_id: string;
  patient_id: string;
  old_doctor_id: string;
  new_doctor_id: string;
};

export type DoctorQueueConnectionState =
  | "initialized"
  | "connecting"
  | "connected"
  | "unavailable"
  | "failed"
  | "disconnected";

export type DoctorQueueSubscriptionState =
  | "pending"
  | "subscribed"
  | "failed"
  | "unavailable";

export function useDoctorQueueRealtime(
  token: string | null,
  tenantId: string | null | undefined,
  doctorId: string | null | undefined,
  onCheckedIn: (event: PatientCheckedInEvent) => void,
  onReassigned?: (event: PatientReassignedEvent) => void,
): {
  connectionState: DoctorQueueConnectionState;
  subscriptionState: DoctorQueueSubscriptionState;
} {
  const onCheckedInRef = useRef(onCheckedIn);
  onCheckedInRef.current = onCheckedIn;

  const onReassignedRef = useRef(onReassigned);
  onReassignedRef.current = onReassigned;

  const [connectionState, setConnectionState] =
    useState<DoctorQueueConnectionState>("initialized");
  const [subscriptionState, setSubscriptionState] =
    useState<DoctorQueueSubscriptionState>("unavailable");

  useEffect(() => {
    if (!token || !tenantId || !doctorId) {
      setConnectionState("unavailable");
      setSubscriptionState("unavailable");
      return;
    }

    const echo = getEcho(token);
    const channelName = `tenant.${tenantId}.doctor.${doctorId}`;
    const pusherChannelName = `private-${channelName}`;

    const checkedInHandler = (event: PatientCheckedInEvent) => {
      onCheckedInRef.current(event);
    };

    const reassignedHandler = (event: PatientReassignedEvent) => {
      onReassignedRef.current?.(event);
    };

    setSubscriptionState("pending");

    const channel = echo.private(channelName);
    channel
      .subscribed(() => {
        setSubscriptionState("subscribed");
      })
      .error(() => {
        setSubscriptionState("failed");
      })
      .listen(".patient.checked-in", checkedInHandler)
      .listen(".patient.reassigned", reassignedHandler);

    const pusher = echo.connector.pusher;
    const existingChannel = pusher.channel(pusherChannelName);
    if (existingChannel?.subscribed) {
      setSubscriptionState("subscribed");
    }

    const syncConnectionState = () => {
      setConnectionState(pusher.connection.state as DoctorQueueConnectionState);
    };
    syncConnectionState();

    const onStateChange = (states: { current: DoctorQueueConnectionState }) => {
      setConnectionState(states.current);
      if (states.current !== "connected") {
        setSubscriptionState((prev) => (prev === "subscribed" ? "pending" : prev));
      }
    };
    pusher.connection.bind("state_change", onStateChange);

    return () => {
      pusher.connection.unbind("state_change", onStateChange);
      channel.stopListening(".patient.checked-in", checkedInHandler);
      channel.stopListening(".patient.reassigned", reassignedHandler);
      echo.leave(channelName);
      setSubscriptionState("unavailable");
    };
  }, [token, tenantId, doctorId]);

  return { connectionState, subscriptionState };
}
