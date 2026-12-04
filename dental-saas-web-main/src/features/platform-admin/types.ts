export interface PlatformAdmin {
  id: string;
  name: string;
  email: string;
}

export interface PageMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface IntegrityIssue {
  code: string;
  severity: "info" | "warning" | "critical" | string;
  message: string;
}

export type ClinicDeletionBlocker = "not_suspended" | "suspended_recently" | "export_required";

export interface ClinicDeletion {
  allowed: boolean;
  blockers: ClinicDeletionBlocker[];
  deletable_at: string | null;
}

export interface ClinicDeletionCounts {
  rows?: Record<string, number>;
  users_deleted?: number;
  users_moved?: number;
  members_detached?: number;
}

export interface ClinicDeletionResult {
  counts?: ClinicDeletionCounts;
  file_failures?: string[];
}

export interface ClinicUsageCounts {
  appointments: number;
  patients: number;
  invoices: number;
  payments: number;
  patient_treatments: number;
}

export interface ClinicUsage {
  tenant_id: string;
  last_activity_at: string | null;
  active_users_count: number;
  counts_7d: ClinicUsageCounts;
  counts_30d: ClinicUsageCounts;
}

export interface ClinicSummary {
  id: string;
  name: string;
  subdomain: string;
  locale: string | null;
  /** Modules turned off for this clinic (see lib/clinicModules); empty means every module is on. */
  disabled_modules?: string[];
  status: string;
  is_suspended: boolean;
  suspended_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  /** Only on single-clinic responses (show, create, update, suspend, activate), not on the list. */
  last_activity_at?: string | null;
  last_exported_at: string | null;
  deletion: ClinicDeletion;
  counts: {
    members: number;
    active_members: number;
    active_owners: number;
    doctors: number;
    inactive_memberships: number;
  };
  issues: IntegrityIssue[];
  owners?: ClinicOwner[];
}

export type SubscriptionStatus = "trial" | "active" | "expired";

export interface PlatformSubscription {
  id: string;
  tenant_id: string;
  /** solo | basic | advanced; older rows may hold other text. */
  plan_type: string;
  status: SubscriptionStatus | string;
  start_date: string;
  end_date: string;
  marked_paid_at: string | null;
  notes: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface SubscriptionInput {
  plan_type: string;
  status: string;
  start_date: string;
  end_date: string;
  notes: string | null;
}

export interface ClinicOwner {
  membership_id: string;
  membership_active: boolean;
  roles: string[];
  user: { id: string; name: string; email: string; is_active: boolean } | null;
}

export interface MembershipRecord {
  id: string;
  is_active: boolean;
  roles: string[];
  effective_roles: string[];
  created_at: string | null;
  updated_at: string | null;
  user: {
    id: string;
    name: string;
    email: string;
    is_active: boolean;
    account_role: string | null;
    primary_clinic_id: string | null;
  } | null;
  clinic: {
    id: string;
    name: string;
    subdomain: string;
    status: string;
  } | null;
}

export interface PlatformUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  account_role: string | null;
  primary_clinic_id: string | null;
  locale: string | null;
  created_at: string | null;
  updated_at: string | null;
  last_activity_at: string | null;
  issues: IntegrityIssue[];
  memberships: MembershipRecord[];
}

export interface AuditRecord {
  id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  tenant_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string | null;
  admin: { id: string; name: string; email: string } | null;
}

export interface DashboardSnapshot {
  clinics: {
    total: number;
    active: number;
    suspended: number;
    new: number;
    new_window_days: number;
    no_active_owner: number;
    no_doctors: number;
    inactive_memberships: number;
    integrity_issues: number;
  };
  users: { total: number; active: number };
  recent_clinics: Array<{
    id: string;
    name: string;
    subdomain: string;
    status: string;
    created_at: string | null;
  }>;
  recent_status_changes: AuditPreview[];
  recent_activity: AuditPreview[];
}

export interface AuditPreview {
  id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  tenant_id: string | null;
  admin: { id: string; name: string; email: string } | null;
  created_at: string | null;
}
