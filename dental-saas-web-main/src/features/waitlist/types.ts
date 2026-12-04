export type WaitlistStatus = "waiting" | "booked" | "removed";

/** List filter: "expired" is waiting entries whose date range has ended; "all" is every entry. */
export type WaitlistListStatus = WaitlistStatus | "expired" | "all";

/** "oldest" = waiting longest first; "date_from" = soonest start date first. */
export type WaitlistSort = "oldest" | "date_from";

export interface WaitlistPatientSummary {
  id: string;
  full_name: string;
  phone: string | null;
  date_of_birth: string | null;
  age: number | null;
}

export interface WaitlistDoctorSummary {
  id: string;
  name: string;
}

export interface WaitlistTreatmentSummary {
  id: string;
  name_ar: string;
  name_en: string | null;
  estimated_duration_minutes: number;
}

export interface WaitlistEntry {
  id: string;
  patient: WaitlistPatientSummary;
  preferred_doctor: WaitlistDoctorSummary | null;
  treatment: WaitlistTreatmentSummary | null;
  date_from: string;
  /** Null means open-ended. */
  date_to: string | null;
  /** HH:mm. Both null means any time during clinic hours. */
  time_from: string | null;
  time_to: string | null;
  duration_minutes: number;
  status: WaitlistStatus;
  /** Waiting, but the date range has ended: hidden from the default list and not bookable. */
  is_expired: boolean;
  appointment_id: string | null;
  notes: string | null;
  created_at: string;
}

/** Status is set by the server and is not accepted on create or update. */
export interface CreateWaitlistEntryPayload {
  patient_id: string;
  preferred_doctor_id?: string | null;
  treatment_template_id?: string | null;
  date_from: string;
  date_to?: string | null;
  time_from?: string | null;
  time_to?: string | null;
  duration_minutes?: number;
  notes?: string | null;
}

/** An entry keeps its patient for life, so patient_id is not sent on update. */
export type UpdateWaitlistEntryPayload = Partial<Omit<CreateWaitlistEntryPayload, "patient_id">>;

export interface WaitlistMatchQuery {
  doctor_id: string;
  date: string;
  time: string;
  duration_minutes: number;
  /** The patient who gave up the slot, so they are not offered it back. */
  exclude_patient_id?: string;
}

export interface BookWaitlistEntryPayload {
  doctor_id: string;
  scheduled_at: string;
  duration_minutes: number;
  service_id?: string | null;
  fee?: number | null;
}

export interface WaitlistFilters {
  status: WaitlistListStatus;
  doctor_id: string;
  /** YYYY-MM-DD: entries whose date range covers this day. Empty = any. */
  date: string;
  search: string;
  sort: WaitlistSort;
  page: number;
  per_page: number;
}
