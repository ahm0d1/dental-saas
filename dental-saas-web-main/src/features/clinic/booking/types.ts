export type ClinicVisitTypeKey = "consultation" | "follow_up";

export type ClinicVisitTypeSetting = {
  key: ClinicVisitTypeKey;
  duration_minutes: number;
  enabled_online: boolean;
};

export type ClinicBookingDoctor = {
  id: string;
  name: string;
  accepts_online_booking: boolean;
};

export type ClinicBookingSettings = {
  slug: string | null;
  online_booking_enabled: boolean;
  whatsapp_enabled: boolean;
  public_name: string | null;
  contact_phone: string | null;
  timezone: string;
  min_notice_minutes: number;
  max_horizon_days: number;
  pending_expiry_working_minutes: number;
  reschedule_hold_working_minutes: number;
  temp_hold_minutes: number;
  self_cancel_cutoff_hours: number;
  max_active_upcoming_per_phone: number;
  max_pending_per_phone: number;
  max_bookings_per_phone_per_day: number;
  online_slot_minutes: number;
  allow_reschedule_any_doctor: boolean;
  visit_types: ClinicVisitTypeSetting[];
  doctors: ClinicBookingDoctor[];
};

export type ClinicBookingSettingsUpdate = Omit<
  ClinicBookingSettings,
  | "doctors"
  | "max_bookings_per_phone_per_day"
  | "pending_expiry_working_minutes"
> & {
  doctors: Array<Pick<ClinicBookingDoctor, "id" | "accepts_online_booking">>;
};
