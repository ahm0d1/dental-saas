export interface ServiceDurationFeeSource {
  default_price: number;
  estimated_duration_minutes: number;
}

export interface AppointmentServiceDraft {
  duration_minutes: number;
  fee: number;
}

/** Snapshot defaults from the selected visit service (user may edit afterward). */
export function applyServiceDefaultsToAppointmentDraft(
  service: ServiceDurationFeeSource,
  previous?: Partial<AppointmentServiceDraft>
): AppointmentServiceDraft {
  return {
    duration_minutes: previous?.duration_minutes ?? service.estimated_duration_minutes,
    fee: previous?.fee ?? service.default_price,
  };
}
