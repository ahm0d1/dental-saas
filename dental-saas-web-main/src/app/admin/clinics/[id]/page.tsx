"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, KeyboardEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { clinicRoles } from "@/features/platform-admin/roles";
import { ClinicModulesPanel } from "@/features/platform-admin/ClinicModulesPanel";
import { PrescriptionTemplatePanel } from "@/features/platform-admin/PrescriptionTemplatePanel";
import { SubscriptionPanel } from "@/features/platform-admin/SubscriptionPanel";
import { ClinicDeletion, ClinicDeletionResult, ClinicSummary, MembershipRecord, PageMeta, PlatformUser } from "@/features/platform-admin/types";
import { ConfirmDialog, ErrorBlock, Field, dangerButtonClassName, formatWhen, IssueList, LoadingBlock, Pager, Panel, Select, StatusBadge, Tabs } from "@/features/platform-admin/ui";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { useLocale, useToast } from "@/hooks";
import { getEnumLabel } from "@/lib/i18n/enums";
import Checkbox from "@/components/form/input/Checkbox";

type FieldErrors = Record<string, string[]>;
type ClinicTab = "overview" | "members" | "settings" | "subscription" | "access";

function ExportSpinner() {
  return (
    <svg className="size-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

const emptyDeletion: ClinicDeletion = { allowed: false, blockers: [], deletable_at: null };

export default function ClinicDetailPage() {
  const { t, locale: uiLocale, formatNumber, formatDateTime } = useLocale();
  const { toast } = useToast();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [clinic, setClinic] = useState<ClinicSummary | null>(null);
  const [members, setMembers] = useState<MembershipRecord[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [locale, setLocale] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [confirm, setConfirm] = useState<"suspend" | "activate" | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const [settingsErrors, setSettingsErrors] = useState<FieldErrors>({});
  const [personErrors, setPersonErrors] = useState<FieldErrors>({});
  const [existingErrors, setExistingErrors] = useState<FieldErrors>({});
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [ownerRole, setOwnerRole] = useState("owner");
  const [userQuery, setUserQuery] = useState("");
  const [userChoices, setUserChoices] = useState<PlatformUser[]>([]);
  const [existingUserId, setExistingUserId] = useState("");
  const [existingRole, setExistingRole] = useState("owner");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const [typedName, setTypedName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [deleteErrors, setDeleteErrors] = useState<FieldErrors>({});
  const [tab, setTab] = useState<ClinicTab>("overview");

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([platformApi.clinic(id), platformApi.memberships({ clinic_id: id, page, per_page: 10 })])
      .then(([nextClinic, nextMembers]) => {
        setClinic(nextClinic);
        setName(nextClinic.name);
        setLocale(nextClinic.locale ?? "");
        setSubdomain(nextClinic.subdomain);
        setMembers(nextMembers.items);
        setMeta(nextMembers.meta);
      })
      .catch((err: unknown) => setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.loadClinicError", "Unable to load this clinic.")))
      .finally(() => setLoading(false));
  }, [id, page, t]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (userQuery.trim().length < 2) return;
    const timer = setTimeout(() => {
      // Only this clinic's users: a role cannot be added in a clinic other than the user's own.
      platformApi.users({ search: userQuery, clinic_id: id, per_page: 8 }).then((result) => setUserChoices(result.items)).catch(() => setUserChoices([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [userQuery, id]);

  const reject = (err: unknown, fallback: string, setErrors: (errors: FieldErrors) => void) => {
    if (err instanceof PlatformApiError && err.status === 422 && err.errors && Object.keys(err.errors).length > 0) {
      setErrors(err.errors);
      return;
    }
    setErrors({});
    toast.error(err instanceof PlatformApiError && err.message ? err.message : fallback);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setSettingsErrors({});
    try {
      const updated = await platformApi.updateClinic(id, { name, locale, subdomain });
      setClinic(updated);
      toast.success(t("platformAdmin.settingsSaved", "Clinic settings saved."));
    } catch (err: unknown) {
      reject(err, t("platformAdmin.updateFailed", "Update failed."), setSettingsErrors);
    } finally {
      setBusy(false);
    }
  };

  const addNewPerson = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setPersonErrors({});
    try {
      await platformApi.addClinicMember(id, {
        role: ownerRole,
        name: ownerName,
        email: ownerEmail,
        password: ownerPassword,
      });
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPassword("");
      toast.success(ownerRole === "owner"
        ? t("platformAdmin.ownerAdded", "Owner added to this clinic.")
        : t("platformAdmin.roleAddedHere", "Role added for this clinic."));
      load();
    } catch (err: unknown) {
      reject(err, t("platformAdmin.couldNotAddPerson", "Could not add this person."), setPersonErrors);
    } finally {
      setBusy(false);
    }
  };

  const addExistingPerson = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setExistingErrors({});
    try {
      await platformApi.addClinicMember(id, { role: existingRole, user_id: existingUserId });
      setUserQuery("");
      setExistingUserId("");
      setUserChoices([]);
      toast.success(t("platformAdmin.roleAdded", "Role added."));
      load();
    } catch (err: unknown) {
      reject(err, t("platformAdmin.couldNotAddRole", "Could not add this role."), setExistingErrors);
    } finally {
      setBusy(false);
    }
  };

  const runStatus = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const updated = confirm === "suspend" ? await platformApi.suspendClinic(id) : await platformApi.activateClinic(id);
      setClinic(updated);
      setConfirm(null);
      toast.success(confirm === "suspend"
        ? t("platformAdmin.clinicSuspended", "Clinic suspended. Memberships were kept.")
        : t("platformAdmin.clinicActivated", "Clinic activated."));
    } catch (err: unknown) {
      const first = err instanceof PlatformApiError ? Object.values(err.errors ?? {}).find((messages) => messages[0])?.[0] : undefined;
      toast.error(first || (err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.statusChangeFailed", "Status change failed.")));
    } finally {
      setBusy(false);
    }
  };

  const downloadExport = async () => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      const file = await platformApi.exportClinic(id);
      const url = URL.createObjectURL(file.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      try {
        setClinic(await platformApi.clinic(id));
      } catch {
        // The file is already saved. The next visit shows the export time.
      }
    } catch (err: unknown) {
      toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.exportFailed", "Could not export clinic data."));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const openDelete = () => {
    if (!clinic?.deletion?.allowed || deletingRef.current) return;
    setTypedName("");
    setAdminPassword("");
    setAcknowledged(false);
    setDeleteErrors({});
    setDeleteOpen(true);
  };

  const runDelete = async () => {
    if (!clinic || deletingRef.current) return;
    if (typedName.trim() !== clinic.name.trim() || !acknowledged) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteErrors({});
    try {
      const result = await platformApi.deleteClinic(id, {
        confirm_name: typedName.trim(),
        admin_password: adminPassword,
      });
      toast.success(deletionSummary(result, t, formatNumber, uiLocale));
      setDeleteOpen(false);
      router.push("/admin/clinics");
    } catch (err: unknown) {
      if (err instanceof PlatformApiError && err.status === 422 && err.errors && Object.keys(err.errors).length > 0) {
        setDeleteErrors(err.errors);
        return;
      }
      toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.deleteFailed", "Could not delete this clinic."));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  if (loading) return <LoadingBlock />;
  if (error || !clinic) return <ErrorBlock message={error || t("platformAdmin.clinicNotFound", "Clinic not found.")} onRetry={load} />;

  const roleList = (roles: string[]) => roles.map((role) => getEnumLabel("role", role, uiLocale)).join(t("platformAdmin.roleSeparator", ", ")) || t("platformAdmin.noRole", "No role");
  const knownLocale = locale === "ar" || locale === "en" || locale === "";
  const deletion = clinic.deletion ?? emptyDeletion;
  const deletableAt = formatDateTime(deletion.deletable_at);
  const blockerText = (code: string) => {
    if (code === "not_suspended") return t("platformAdmin.deleteBlockerNotSuspended", "Suspend the clinic first.");
    if (code === "suspended_recently") {
      return t("platformAdmin.deleteBlockerSuspendedRecently", "Deletion is available after {date}.").replace("{date}", deletableAt);
    }
    if (code === "export_required") {
      return t("platformAdmin.deleteBlockerExportRequired", "Export the clinic data after it was suspended, and within the last 24 hours.");
    }
    return code;
  };
  const extraDeleteErrors = Object.entries(deleteErrors)
    .filter(([key]) => key !== "confirm_name" && key !== "admin_password")
    .flatMap(([, messages]) => messages)
    .map((message) => blockerText(message));
  const canConfirm = deletion.allowed && typedName.trim() === clinic.name.trim() && acknowledged && !deleting;
  const submitOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void runDelete();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/clinics" className="text-sm text-brand-600">{t("platformAdmin.clinics", "Clinics")}</Link>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{clinic.name}</h1>
          <p className="text-sm text-gray-500">{t("platformAdmin.clinicActivity", "{subdomain} · created {created} · last activity {activity}")
            .replace("{subdomain}", clinic.subdomain)
            .replace("{created}", formatWhen(clinic.created_at, uiLocale))
            .replace("{activity}", formatWhen(clinic.last_activity_at, uiLocale))}</p>
        </div>
        <StatusBadge value={clinic.status} />
      </div>
      <Tabs
        label={t("platformAdmin.clinicTabs", "Clinic sections")}
        active={tab}
        onChange={setTab}
        tabs={[
          { key: "overview", label: t("platformAdmin.tabOverview", "Overview") },
          { key: "members", label: t("platformAdmin.tabMembers", "Members") },
          { key: "settings", label: t("platformAdmin.tabSettings", "Settings") },
          { key: "subscription", label: t("platformAdmin.tabSubscription", "Subscription") },
          { key: "access", label: t("platformAdmin.tabAccess", "Access & deletion") },
        ]}
      />
      <div role="tabpanel" id={`tabpanel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-5">
        {tab === "overview" && (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title={t("platformAdmin.membershipTitle", "Membership")}>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-gray-500">{t("platformAdmin.activeOwners", "Active owners")}</dt><dd className="font-semibold">{formatNumber(clinic.counts.active_owners)}</dd></div>
                  <div><dt className="text-gray-500">{t("platformAdmin.columnDoctors", "Doctors")}</dt><dd className="font-semibold">{formatNumber(clinic.counts.doctors)}</dd></div>
                  <div><dt className="text-gray-500">{t("platformAdmin.columnMembers", "Members")}</dt><dd className="font-semibold">{formatNumber(clinic.counts.members)}</dd></div>
                  <div><dt className="text-gray-500">{t("platformAdmin.inactiveCount", "Inactive")}</dt><dd className="font-semibold">{formatNumber(clinic.counts.inactive_memberships)}</dd></div>
                </dl>
              </Panel>
              <Panel title={t("platformAdmin.configuration", "Configuration")}>
                <IssueList issues={clinic.issues} />
              </Panel>
            </div>
            <Panel title={t("platformAdmin.owners", "Owners")}>
              {(clinic.owners ?? []).length === 0 ? <p className="text-sm text-gray-500">{t("platformAdmin.noOwners", "No owner memberships.")}</p> : (
                <ul className="space-y-2 text-sm">
                  {(clinic.owners ?? []).map((owner) => {
                    const status = getEnumLabel("tenantStatus", owner.membership_active && owner.user?.is_active ? "active" : "inactive", uiLocale);
                    const summary = t("platformAdmin.ownerSummary", "{name} · {roles} · {status}")
                      .replace("{roles}", roleList(owner.roles))
                      .replace("{status}", status);
                    const nameNode = owner.user
                      ? <Link className="text-brand-600 dark:text-brand-400" href={`/admin/users/${owner.user.id}`}>{owner.user.name}</Link>
                      : t("platformAdmin.missingUser", "Missing user");
                    return <li key={owner.membership_id}>{phraseWithName(summary, nameNode)}</li>;
                  })}
                </ul>
              )}
            </Panel>
          </>
        )}
        {tab === "members" && (
          <>
            <Panel title={t("platformAdmin.membersTitle", "Members")}>
              {members.length === 0 ? <p className="text-sm text-gray-500">{t("platformAdmin.noMembersHere", "This clinic has no members.")}</p> : (
                <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                  {members.map((member) => {
                    const summary = t("platformAdmin.memberSummary", "{name} · {roles}").replace("{roles}", roleList(member.effective_roles));
                    const nameNode = member.user
                      ? <Link className="text-brand-600 dark:text-brand-400" href={`/admin/users/${member.user.id}`}>{member.user.name}</Link>
                      : t("platformAdmin.missingUser", "Missing user");
                    return (
                      <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>{phraseWithName(summary, nameNode)}</span>
                        <StatusBadge value={member.is_active} label={member.is_active ? t("platformAdmin.badgeMembershipActive", "Membership active") : t("platformAdmin.revoked", "Revoked")} />
                      </li>
                    );
                  })}
                </ul>
              )}
              <Pager meta={meta} onPage={setPage} />
            </Panel>
            <Panel title={t("platformAdmin.addRoleTitle", "Add an owner or role")}>
              <p className="mb-3 text-sm text-gray-500">{t("platformAdmin.addRoleHint", "Create a new account for this clinic, or give an existing user a role here. A role belongs to this clinic only.")}</p>
              <form onSubmit={(event) => void addNewPerson(event)} className="grid gap-3 md:grid-cols-2">
                <FormField label={t("platformAdmin.fullName", "Full name")} required error={personErrors.name}>
                  <Field placeholder={t("platformAdmin.fullName", "Full name")} value={ownerName} onChange={(event) => setOwnerName(event.target.value)} required aria-label={t("platformAdmin.fullName", "Full name")} />
                </FormField>
                <FormField label={t("platformAdmin.email", "Email")} required error={personErrors.email}>
                  <Field type="email" placeholder={t("platformAdmin.email", "Email")} value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} required aria-label={t("platformAdmin.email", "Email")} />
                </FormField>
                <FormField label={t("platformAdmin.password", "Password")} required error={personErrors.password}>
                  <Field type="password" placeholder={t("platformAdmin.password", "Password")} value={ownerPassword} onChange={(event) => setOwnerPassword(event.target.value)} required minLength={8} aria-label={t("platformAdmin.password", "Password")} />
                </FormField>
                <FormField label={t("platformAdmin.role", "Role")} error={personErrors.role}>
                  <Select value={ownerRole} onChange={setOwnerRole} aria-label={t("platformAdmin.role", "Role")}>
                    {clinicRoles.map((role) => <option key={role} value={role}>{getEnumLabel("role", role, uiLocale)}</option>)}
                  </Select>
                </FormField>
                <Button size="sm" disabled={busy}>{t("platformAdmin.addToClinic", "Add to this clinic")}</Button>
              </form>
              <form onSubmit={(event) => void addExistingPerson(event)} className="mt-4 grid gap-3 border-t border-gray-100 pt-4 dark:border-gray-800 md:grid-cols-2">
                <FormField label={t("platformAdmin.searchExistingUser", "Search an existing user")}>
                  <Field placeholder={t("platformAdmin.searchExistingUser", "Search an existing user")} value={userQuery} onChange={(event) => { setUserQuery(event.target.value); setExistingUserId(""); }} aria-label={t("platformAdmin.searchExistingUser", "Search an existing user")} />
                </FormField>
                <FormField label={t("platformAdmin.selectUser", "Select a user")} required error={existingErrors.user_id}>
                  <Select value={existingUserId} onChange={setExistingUserId} required aria-label={t("platformAdmin.selectUser", "Select a user")}>
                    <option value="">{t("platformAdmin.selectUser", "Select a user")}</option>
                    {userChoices.map((person) => (
                      <option key={person.id} value={person.id}>
                        {t("platformAdmin.personOption", "{name} · {email}").replace("{name}", person.name).replace("{email}", person.email)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label={t("platformAdmin.role", "Role")} error={existingErrors.role}>
                  <Select value={existingRole} onChange={setExistingRole} aria-label={t("platformAdmin.role", "Role")}>
                    {clinicRoles.map((role) => <option key={role} value={role}>{getEnumLabel("role", role, uiLocale)}</option>)}
                  </Select>
                </FormField>
                <Button variant="outline" size="sm" disabled={busy || !existingUserId}>{t("platformAdmin.addRoleToUser", "Add role to selected user")}</Button>
              </form>
            </Panel>
          </>
        )}
        {tab === "settings" && (
          <>
            <Panel title={t("platformAdmin.safeSettings", "Safe settings")}>
              <form onSubmit={(event) => void save(event)} className="grid gap-3 md:grid-cols-3">
                <FormField label={t("platformAdmin.clinicName", "Clinic name")} required error={settingsErrors.name}>
                  <Field value={name} onChange={(event) => setName(event.target.value)} required aria-label={t("platformAdmin.clinicName", "Clinic name")} />
                </FormField>
                <FormField label={t("platformAdmin.subdomain", "Clinic ID")} required error={settingsErrors.subdomain} hint={t("platformAdmin.subdomainHint", "Lowercase letters, numbers and - only, e.g. dr-ayman")}>
                  <Field value={subdomain} onChange={(event) => setSubdomain(event.target.value)} required aria-label={t("platformAdmin.subdomain", "Clinic ID")} />
                </FormField>
                <FormField label={t("platformAdmin.locale", "Locale")} error={settingsErrors.locale}>
                  <Select value={locale} onChange={setLocale} aria-label={t("platformAdmin.locale", "Locale")}>
                    {locale === "" && <option value="">{t("common.selectPlaceholder", "— Select —")}</option>}
                    {!knownLocale && <option value={locale}>{locale}</option>}
                    <option value="ar">{t("platformAdmin.localeAr", "Arabic")}</option>
                    <option value="en">{t("platformAdmin.localeEn", "English")}</option>
                  </Select>
                </FormField>
                <Button size="sm" disabled={busy}>{t("platformAdmin.saveSettings", "Save settings")}</Button>
              </form>
            </Panel>
            <ClinicModulesPanel
              key={`${clinic.id}:${(clinic.disabled_modules ?? []).join(",")}`}
              clinic={clinic}
              onSaved={setClinic}
            />
            <PrescriptionTemplatePanel clinicId={id} />
          </>
        )}
        {tab === "subscription" && <SubscriptionPanel clinicId={id} activeUsers={clinic.counts.active_members} />}
        {tab === "access" && (
          <>
            <Panel title={t("platformAdmin.access", "Access")}>
              <p className="mb-3 text-sm text-gray-500">{t("platformAdmin.accessHint", "Suspending blocks clinic sign-in. It does not delete patients, invoices, or memberships.")}</p>
              {clinic.is_suspended ? (
                <Button size="sm" onClick={() => setConfirm("activate")}>{t("platformAdmin.activateClinic", "Activate clinic")}</Button>
              ) : (
                <Button size="sm" className={dangerButtonClassName} onClick={() => setConfirm("suspend")}>{t("platformAdmin.suspendClinic", "Suspend clinic")}</Button>
              )}
            </Panel>
            <Panel title={t("platformAdmin.exportClinic", "Export clinic data")}>
              <p className="text-sm text-gray-500">{t("platformAdmin.exportWarning", "This file contains patient data and must be kept safe.")}</p>
              <p className="mt-2 text-sm font-medium text-gray-800 dark:text-gray-100">
                {clinic.last_exported_at
                  ? t("platformAdmin.lastExport", "Last export: {date}").replace("{date}", formatDateTime(clinic.last_exported_at))
                  : t("platformAdmin.neverExported", "Never exported")}
              </p>
              <div className="mt-3">
                <Button size="sm" disabled={exporting} startIcon={exporting ? <ExportSpinner /> : undefined} onClick={() => void downloadExport()}>
                  {exporting ? t("platformAdmin.exporting", "Exporting...") : t("platformAdmin.exportClinic", "Export clinic data")}
                </Button>
              </div>
            </Panel>
            <section
              aria-labelledby="clinic-danger-zone"
              className="rounded-2xl border-2 border-error-500 bg-error-50 p-4 shadow-theme-xs dark:bg-error-500/10 md:p-5"
            >
              <h2 id="clinic-danger-zone" className="text-base font-semibold text-error-700 dark:text-error-400">
                {t("platformAdmin.dangerZone", "Danger zone")}
              </h2>
              <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
                {t("platformAdmin.dangerZoneWarning", "Deleting this clinic removes all of its data permanently and cannot be undone.")}
              </p>
              {!deletion.allowed && deletion.blockers.length > 0 && (
                <ul className="mt-3 space-y-2 text-sm text-error-700 dark:text-error-400">
                  {deletion.blockers.map((code, index) => (
                    <li key={`${code}-${index}`} className="flex flex-wrap items-center gap-3">
                      <span>{blockerText(code)}</span>
                      {code === "export_required" && (
                        <span className="text-gray-600 dark:text-gray-300">{t("platformAdmin.exportAboveHint", "Use the export button above, then come back here.")}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <Button size="sm" className={dangerButtonClassName} disabled={!deletion.allowed || deleting} onClick={openDelete}>
                  {t("platformAdmin.deleteClinic", "Delete clinic")}
                </Button>
              </div>
            </section>
          </>
        )}
      </div>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "suspend" ? t("platformAdmin.suspendTitle", "Suspend this clinic?") : t("platformAdmin.activateTitle", "Activate this clinic?")}
        warning={confirm === "suspend" ? t("platformAdmin.suspendWarning", "Staff will lose access until the clinic is activated. Memberships, patients, and billing records stay in place.") : t("platformAdmin.activateWarning", "Staff with active memberships will be able to sign in again.")}
        confirmLabel={confirm === "suspend" ? t("platformAdmin.suspendClinic", "Suspend clinic") : t("platformAdmin.activateClinic", "Activate clinic")}
        tone={confirm === "activate" ? "primary" : "danger"}
        busy={busy}
        onConfirm={() => void runStatus()}
        onClose={() => setConfirm(null)}
      />
      <Modal
        isOpen={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
        className="max-w-md p-5 sm:p-6"
      >
        <h3 className="pe-12 text-lg font-semibold text-error-700 dark:text-error-400">
          {t("platformAdmin.deleteClinicTitle", "Delete this clinic?")}
        </h3>
        <p className="mt-2 text-sm font-semibold text-gray-800 dark:text-white">{clinic.name}</p>
        <div className="mt-4 space-y-3">
          <FormField label={t("platformAdmin.deleteConfirmName", "Type the clinic name")} required error={deleteErrors.confirm_name}>
            <Field
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              onKeyDown={submitOnEnter}
              aria-label={t("platformAdmin.deleteConfirmName", "Type the clinic name")}
              autoComplete="off"
              disabled={deleting}
            />
          </FormField>
          <FormField label={t("platformAdmin.deleteAdminPassword", "Admin password")} required error={deleteErrors.admin_password}>
            <Field
              type="password"
              value={adminPassword}
              onChange={(event) => setAdminPassword(event.target.value)}
              onKeyDown={submitOnEnter}
              aria-label={t("platformAdmin.deleteAdminPassword", "Admin password")}
              autoComplete="current-password"
              disabled={deleting}
            />
          </FormField>
          <label className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-200">
            <Checkbox
              checked={acknowledged}
              disabled={deleting}
              onChange={setAcknowledged}
            />
            <span>{t("platformAdmin.deleteAcknowledge", "I understand this deletion is permanent.")}</span>
          </label>
          {extraDeleteErrors.length > 0 && (
            <ul className="space-y-1 text-sm text-error-600 dark:text-error-400">
              {extraDeleteErrors.map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => { if (!deleting) setDeleteOpen(false); }} disabled={deleting}>
              {t("common.cancel", "Cancel")}
            </Button>
            <Button size="sm" className={dangerButtonClassName} disabled={!canConfirm} onClick={() => void runDelete()}>
              {deleting ? t("platformAdmin.deletingClinic", "Deleting...") : t("platformAdmin.deleteClinicConfirm", "Delete permanently")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function phraseWithName(template: string, name: ReactNode) {
  const [before, after = ""] = template.split("{name}");
  return <>{before}{name}{after}</>;
}

function deletionSummary(
  result: ClinicDeletionResult,
  t: (path: string, fallback?: string) => string,
  formatNumber: (value: number) => string,
  locale: string,
): string {
  const counts = result.counts ?? {};
  const hasCounts = [counts.users_deleted, counts.users_moved, counts.members_detached].some((value) => typeof value === "number");
  const summary = hasCounts
    ? t("platformAdmin.clinicDeleted", "Clinic deleted. {deleted} accounts removed, {moved} moved, and {detached} memberships detached.")
      .replace("{deleted}", formatNumber(counts.users_deleted ?? 0))
      .replace("{moved}", formatNumber(counts.users_moved ?? 0))
      .replace("{detached}", formatNumber(counts.members_detached ?? 0))
    : t("platformAdmin.clinicDeletedShort", "Clinic deleted.");
  const failures = (result.file_failures ?? []).filter((item) => item.trim() !== "");
  if (failures.length === 0) return summary;
  const files = failures.join(locale === "ar" ? "، " : ", ");
  return `${summary} ${t("platformAdmin.clinicDeleteFileFailures", "Some files could not be removed: {files}.").replace("{files}", files)}`;
}
