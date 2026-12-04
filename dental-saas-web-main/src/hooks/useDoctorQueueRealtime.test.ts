import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import {
  PatientReassignedEvent,
  useDoctorQueueRealtime,
} from "./useDoctorQueueRealtime";

type ChannelListener = (payload: unknown) => void;

const channelListeners = new Map<string, ChannelListener>();
const stopListening = vi.fn();

const mockChannel = {
  subscribed: (callback: () => void) => {
    callback();
    return mockChannel;
  },
  error: () => mockChannel,
  listen: (eventName: string, handler: ChannelListener) => {
    channelListeners.set(eventName, handler);
    return mockChannel;
  },
  stopListening,
};

vi.mock("@/lib/echo", () => ({
  getEcho: () => ({
    private: () => mockChannel,
    leave: vi.fn(),
    connector: {
      pusher: {
        connection: {
          state: "connected",
          bind: vi.fn(),
          unbind: vi.fn(),
        },
        channel: () => null,
      },
    },
  }),
}));

afterEach(() => {
  cleanup();
  channelListeners.clear();
  stopListening.mockClear();
});

describe("useDoctorQueueRealtime", () => {
  it("invokes onReassigned when patient.reassigned is received", () => {
    const onReassigned = vi.fn<(event: PatientReassignedEvent) => void>();

    renderHook(() =>
      useDoctorQueueRealtime("token", "tenant-1", "doc-1", vi.fn(), onReassigned),
    );

    const handler = channelListeners.get(".patient.reassigned");
    expect(handler).toBeDefined();

    const payload: PatientReassignedEvent = {
      appointment_id: "appt-1",
      patient_id: "patient-1",
      old_doctor_id: "doc-1",
      new_doctor_id: "doc-2",
    };

    handler?.(payload);

    expect(onReassigned).toHaveBeenCalledWith(payload);
  });

  it("unsubscribes from patient.reassigned on cleanup", () => {
    const { unmount } = renderHook(() =>
      useDoctorQueueRealtime("token", "tenant-1", "doc-1", vi.fn(), vi.fn()),
    );

    unmount();

    expect(stopListening).toHaveBeenCalledWith(
      ".patient.reassigned",
      expect.any(Function),
    );
  });
});
