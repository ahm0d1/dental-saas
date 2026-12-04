import { getApiLocale } from "@/lib/api/apiLocale";
import { extractData, normalizePaginatedResponse } from "@/lib/api/normalizer";
import { ar } from "@/lib/i18n/dictionaries/ar";
import { en } from "@/lib/i18n/dictionaries/en";
import { PaginatedResult } from "@/types";
import {
  AuditRecord,
  ClinicDeletionResult,
  ClinicSummary,
  ClinicUsage,
  DashboardSnapshot,
  MembershipRecord,
  PlatformAdmin,
  PlatformSubscription,
  PlatformUser,
  SubscriptionInput,
} from "./types";
import { WhatsappAccountState, WhatsappClinicRow, WhatsappMessageRow, WhatsappOverview, WhatsappSettings } from "./whatsapp";

const TOKEN_KEY = "dental_platform_admin_token";
const SESSION_EXPIRED_KEY = "dental_platform_admin_session_expired";

let unauthorizedHandler: (() => void) | null = null;

export function platformSessionExpired(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(SESSION_EXPIRED_KEY) === "1";
}

function rememberSessionExpired(): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(SESSION_EXPIRED_KEY, "1");
}

function clearSessionExpired(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(SESSION_EXPIRED_KEY);
}

export class PlatformApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;

  constructor(message: string, status: number, errors?: Record<string, string[]>) {
    super(message);
    this.status = status;
    if (errors) this.errors = errors;
  }
}

export interface PlatformPrescriptionTemplate {
  temporary_url: string | null;
  layout: object | null;
}

export const platformToken = {
  get(): string | null {
    if (typeof window === "undefined") return null;
    return sessionStorage.getItem(TOKEN_KEY);
  },
  set(token: string): void {
    sessionStorage.setItem(TOKEN_KEY, token);
  },
  clear(): void {
    sessionStorage.removeItem(TOKEN_KEY);
  },
  onUnauthorized(handler: () => void): () => void {
    unauthorizedHandler = handler;
    return () => {
      if (unauthorizedHandler === handler) unauthorizedHandler = null;
    };
  },
};

function adminBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://127.0.0.1:8000/api/v1";
  const trimmed = envUrl.replace(/\/+$/, "");
  const root = trimmed.replace(/\/api\/v1$/, "");
  return `${root}/admin`;
}

type Query = Record<string, string | number | boolean | null | undefined>;

function adminText(key: "networkError" | "requestFailed"): string {
  return (getApiLocale().startsWith("ar") ? ar : en).platformAdmin[key];
}

async function request<T>(path: string, options: { method?: string; body?: unknown; query?: Query; auth?: boolean } = {}): Promise<T> {
  const params = new URLSearchParams();
  Object.entries(options.query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.append(key, String(value));
  });
  const query = params.toString();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": getApiLocale(),
  };
  if (options.auth !== false) {
    const token = platformToken.get();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const formData = typeof FormData !== "undefined" && options.body instanceof FormData ? options.body : null;
  if (formData === null && options.body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${adminBaseUrl()}${path}${query ? `?${query}` : ""}`, {
      method: options.method ?? "GET",
      headers,
      body: formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    });
  } catch {
    throw new PlatformApiError(adminText("networkError"), 0);
  }

  const payload = (await response.json().catch(() => null)) as {
    message?: string;
    data?: T;
    errors?: Record<string, string[]>;
  } | null;
  if (!response.ok) {
    if (response.status === 401) {
      if (options.auth !== false) rememberSessionExpired();
      platformToken.clear();
      if (options.auth !== false) unauthorizedHandler?.();
    }
    throw new PlatformApiError(payload?.message || adminText("requestFailed"), response.status, fieldErrors(payload?.errors));
  }
  return (payload ?? {}) as T;
}

function fieldErrors(errors: unknown): Record<string, string[]> | undefined {
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) return undefined;
  return errors as Record<string, string[]>;
}

function countValue(source: Record<string, unknown>, key: string): number | undefined {
  const value = source[key];
  return typeof value === "number" ? value : undefined;
}

function rowCounts(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const rows: Record<string, number> = {};
  Object.entries(value as Record<string, unknown>).forEach(([key, count]) => {
    if (typeof count === "number") rows[key] = count;
  });
  return rows;
}

function deletionResult(payload: unknown): ClinicDeletionResult {
  const data = extractData<Record<string, unknown>>(payload);
  const source = data && typeof data === "object" ? data : {};
  const nested = source.counts;
  const counts = nested && typeof nested === "object" && !Array.isArray(nested)
    ? nested as Record<string, unknown>
    : source;
  const listed = source.file_failures ?? counts.file_failures;
  const fileFailures = Array.isArray(listed)
    ? listed.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : [];

  return {
    counts: {
      rows: rowCounts(counts.rows),
      users_deleted: countValue(counts, "users_deleted"),
      users_moved: countValue(counts, "users_moved"),
      members_detached: countValue(counts, "members_detached"),
    },
    file_failures: fileFailures,
  };
}

export function filenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (encoded?.[1]) {
    const value = encoded[1].trim().replace(/^"|"$/g, "");
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(header);
  if (quoted?.[1]) return quoted[1];
  const plain = /filename\s*=\s*([^;]+)/i.exec(header);
  const name = plain?.[1]?.trim();
  return name || null;
}

async function downloadFile(path: string): Promise<{ blob: Blob; filename: string }> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": getApiLocale(),
  };
  const token = platformToken.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${adminBaseUrl()}${path}`, { method: "GET", headers });
  } catch {
    throw new PlatformApiError(adminText("networkError"), 0);
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      message?: string;
      errors?: Record<string, string[]>;
    } | null;
    if (response.status === 401) {
      rememberSessionExpired();
      platformToken.clear();
      unauthorizedHandler?.();
    }
    throw new PlatformApiError(payload?.message || adminText("requestFailed"), response.status, fieldErrors(payload?.errors));
  }

  return {
    blob: await response.blob(),
    filename: filenameFromContentDisposition(response.headers.get("Content-Disposition")) ?? "clinic-export.json",
  };
}

export const platformApi = {
  async login(email: string, password: string): Promise<PlatformAdmin> {
    const body = await request<{ data: { access_token: string; admin: PlatformAdmin } }>("/auth/login", {
      method: "POST",
      body: { email, password, device_name: "platform_admin" },
      auth: false,
    });
    const session = extractData<{ access_token: string; admin: PlatformAdmin }>(body);
    platformToken.set(session.access_token);
    clearSessionExpired();
    return session.admin;
  },
  async me(): Promise<PlatformAdmin> {
    const body = await request("/auth/me");
    return extractData<PlatformAdmin>(body);
  },
  async logout(): Promise<void> {
    try {
      await request("/auth/logout", { method: "POST" });
    } finally {
      platformToken.clear();
    }
  },
  async dashboard(): Promise<DashboardSnapshot> {
    return extractData<DashboardSnapshot>(await request("/dashboard"));
  },
  clinics(query: Query): Promise<PaginatedResult<ClinicSummary>> {
    return request("/clinics", { query }).then(normalizePaginatedResponse<ClinicSummary>);
  },
  clinicsUsage(): Promise<ClinicUsage[]> {
    return request("/clinics/usage").then((body) => {
      const data = extractData<ClinicUsage[]>(body);
      return Array.isArray(data) ? data : [];
    });
  },
  clinic(id: string): Promise<ClinicSummary> {
    return request(`/clinics/${id}`).then((body) => extractData<ClinicSummary>(body));
  },
  exportClinic(id: string): Promise<{ blob: Blob; filename: string }> {
    return downloadFile(`/clinics/${id}/export`);
  },
  createClinic(body: { name: string; subdomain: string; locale?: string }): Promise<ClinicSummary> {
    return request("/clinics", { method: "POST", body }).then((payload) => extractData<ClinicSummary>(payload));
  },
  addClinicMember(
    clinicId: string,
    body: { role: string; user_id?: string; name?: string; email?: string; password?: string; phone?: string },
  ): Promise<MembershipRecord> {
    return request(`/clinics/${clinicId}/members`, { method: "POST", body }).then((payload) => extractData<MembershipRecord>(payload));
  },
  updateClinic(id: string, body: { name?: string; locale?: string; subdomain?: string; disabled_modules?: string[] }): Promise<ClinicSummary> {
    return request(`/clinics/${id}`, { method: "PATCH", body }).then((payload) => extractData<ClinicSummary>(payload));
  },
  suspendClinic(id: string): Promise<ClinicSummary> {
    return request(`/clinics/${id}/suspend`, { method: "POST" }).then((payload) => extractData<ClinicSummary>(payload));
  },
  activateClinic(id: string): Promise<ClinicSummary> {
    return request(`/clinics/${id}/activate`, { method: "POST" }).then((payload) => extractData<ClinicSummary>(payload));
  },
  deleteClinic(id: string, body: { confirm_name: string; admin_password: string }): Promise<ClinicDeletionResult> {
    return request(`/clinics/${id}`, { method: "DELETE", body }).then((payload) => deletionResult(payload));
  },
  users(query: Query): Promise<PaginatedResult<PlatformUser>> {
    return request("/users", { query }).then(normalizePaginatedResponse<PlatformUser>);
  },
  user(id: string): Promise<PlatformUser> {
    return request(`/users/${id}`).then((body) => extractData<PlatformUser>(body));
  },
  activateUser(id: string): Promise<PlatformUser> {
    return request(`/users/${id}/activate`, { method: "POST" }).then((body) => extractData<PlatformUser>(body));
  },
  deactivateUser(id: string): Promise<PlatformUser> {
    return request(`/users/${id}/deactivate`, { method: "POST" }).then((body) => extractData<PlatformUser>(body));
  },
  revokeSessions(id: string): Promise<PlatformUser> {
    return request(`/users/${id}/revoke-sessions`, { method: "POST" }).then((body) => extractData<PlatformUser>(body));
  },
  memberships(query: Query): Promise<PaginatedResult<MembershipRecord>> {
    return request("/memberships", { query }).then(normalizePaginatedResponse<MembershipRecord>);
  },
  changeRole(id: string, role: string): Promise<MembershipRecord> {
    return request(`/memberships/${id}`, { method: "PATCH", body: { role } }).then((payload) => extractData<MembershipRecord>(payload));
  },
  revokeMembership(id: string): Promise<MembershipRecord> {
    return request(`/memberships/${id}/revoke`, { method: "POST" }).then((payload) => extractData<MembershipRecord>(payload));
  },
  restoreMembership(id: string): Promise<MembershipRecord> {
    return request(`/memberships/${id}/restore`, { method: "POST" }).then((payload) => extractData<MembershipRecord>(payload));
  },
  subscriptions(tenantId: string): Promise<PaginatedResult<PlatformSubscription>> {
    return request("/subscriptions", { query: { tenant_id: tenantId, per_page: 50 } }).then(normalizePaginatedResponse<PlatformSubscription>);
  },
  createSubscription(tenantId: string, body: SubscriptionInput): Promise<PlatformSubscription> {
    return request("/subscriptions", { method: "POST", body: { tenant_id: tenantId, ...body } }).then((payload) => extractData<PlatformSubscription>(payload));
  },
  updateSubscription(id: string, body: SubscriptionInput): Promise<PlatformSubscription> {
    return request(`/subscriptions/${id}`, { method: "PUT", body }).then((payload) => extractData<PlatformSubscription>(payload));
  },
  markSubscriptionPaid(id: string): Promise<PlatformSubscription> {
    return request(`/subscriptions/${id}/mark-paid`, { method: "PATCH" }).then((payload) => extractData<PlatformSubscription>(payload));
  },
  auditLogs(query: Query): Promise<PaginatedResult<AuditRecord>> {
    return request("/audit-logs", { query }).then(normalizePaginatedResponse<AuditRecord>);
  },
  prescriptionTemplate(clinicId: string): Promise<PlatformPrescriptionTemplate> {
    return request(`/tenants/${clinicId}/prescription-template`).then((body) => extractData<PlatformPrescriptionTemplate>(body));
  },
  whatsappOverview(query: Query = {}): Promise<WhatsappOverview> {
    return request("/whatsapp", { query }).then((body) => extractData<WhatsappOverview>(body));
  },
  whatsappClinics(query: Query = {}): Promise<PaginatedResult<WhatsappClinicRow>> {
    return request("/whatsapp/clinics", { query }).then(normalizePaginatedResponse<WhatsappClinicRow>);
  },
  whatsappClinic(tenantId: string): Promise<{ clinic: WhatsappClinicRow; settings: WhatsappSettings }> {
    return request(`/whatsapp/clinics/${tenantId}`).then((body) => extractData<{ clinic: WhatsappClinicRow; settings: WhatsappSettings }>(body));
  },
  updateWhatsappSettings(body: Partial<WhatsappSettings>): Promise<WhatsappSettings> {
    return request("/whatsapp/settings", { method: "PATCH", body }).then((payload) => extractData<WhatsappSettings>(payload));
  },
  updateWhatsappClinic(tenantId: string, body: Partial<WhatsappClinicRow> & { session_name?: string; monthly_limit?: number | null }): Promise<WhatsappAccountState> {
    return request(`/whatsapp/clinics/${tenantId}`, { method: "PATCH", body }).then((payload) => extractData<WhatsappAccountState>(payload));
  },
  createWhatsappSession(tenantId: string, sessionName: string): Promise<WhatsappAccountState> {
    return request(`/whatsapp/clinics/${tenantId}/session`, { method: "POST", body: { session_name: sessionName } }).then((payload) => extractData<WhatsappAccountState>(payload));
  },
  refreshWhatsappSession(tenantId: string): Promise<WhatsappAccountState> {
    return request(`/whatsapp/clinics/${tenantId}/refresh`, { method: "POST" }).then((payload) => extractData<WhatsappAccountState>(payload));
  },
  whatsappQr(tenantId: string): Promise<{ image: string }> {
    return request(`/whatsapp/clinics/${tenantId}/qr`).then((body) => extractData<{ image: string }>(body));
  },
  logoutWhatsappSession(tenantId: string): Promise<WhatsappAccountState> {
    return request(`/whatsapp/clinics/${tenantId}/logout`, { method: "POST", body: { confirm: true } }).then((payload) => extractData<WhatsappAccountState>(payload));
  },
  whatsappMessages(tenantId: string, query: Query = {}): Promise<PaginatedResult<WhatsappMessageRow>> {
    return request(`/whatsapp/clinics/${tenantId}/messages`, { query }).then(normalizePaginatedResponse<WhatsappMessageRow>);
  },
  updatePrescriptionTemplate(clinicId: string, formData: FormData): Promise<PlatformPrescriptionTemplate> {
    return request(`/tenants/${clinicId}/prescription-template`, { method: "POST", body: formData }).then((payload) =>
      extractData<PlatformPrescriptionTemplate>(payload),
    );
  },
};
