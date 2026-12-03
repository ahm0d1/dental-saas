"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { clinicRoles } from "@/features/platform-admin/roles";
import { useLocale, useToast } from "@/hooks";
import { getEnumLabel } from "@/lib/i18n/enums";
import { Locale } from "@/lib/i18n/formatters";
import { ClinicSummary, MembershipRecord, PlatformUser } from "@/features/platform-admin/types";
import { ConfirmDialog, ErrorBlock, Field, dangerButtonClassName, formatWhen, IssueList, LoadingBlock, Panel, Select, StatusBadge } from "@/features/platform-admin/ui";
import Button from "@/components/ui/button/Button";

type FieldErrors = Record<string, string[]>;

export default function UserDetailPage() {
  const { t, locale } = useLocale();
  const { toast } = useToast();
  const params = useParams<{ id: string }>();
  const [user, setUser] = useState<PlatformUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: "deactivate" | "activate" | "sessions" | "role" | "revoke" | "restore"; membership?: MembershipRecord; role?: string }>(null);
  const [roleReset, setRoleReset] = useState(0);
  const [clinicQuery, setClinicQuery] = useState("");
  const [clinicChoices, setClinicChoices] = useState<ClinicSummary[]>([]);
  const [clinicId, setClinicId] = useState("");
  const [newRole, setNewRole] = useState("doctor");
  const [roleErrors, setRoleErrors] = useState<FieldErrors>({});

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    platformApi.user(params.id).then(setUser).catch((err: unknown) => {
      setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.loadUserError", "Unable to load this user."));
    }).finally(() => setLoading(false));
  }, [params.id, t]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (clinicQuery.trim().length < 2) return;
    const timer = setTimeout(() => {
      platformApi.clinics({ search: clinicQuery, per_page: 8 }).then((result) => setClinicChoices(result.items)).catch(() => setClinicChoices([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [clinicQuery]);

  const run = async () => {
    if (!confirm || !user) return;
    setBusy(true);
    try {
      if (confirm.kind === "deactivate") setUser(await platformApi.deactivateUser(user.id));
      if (confirm.kind === "activate") setUser(await platformApi.activateUser(user.id));
      if (confirm.kind === "sessions") setUser(await platformApi.revokeSessions(user.id));
      if (confirm.kind === "role" && confirm.membership && confirm.role) {
        await platformApi.changeRole(confirm.membership.id, confirm.role);
        setUser(await platformApi.user(user.id));
      }
      if (confirm.kind === "revoke" && confirm.membership) {
        await platformApi.revokeMembership(confirm.membership.id);
        setUser(await platformApi.user(user.id));
      }
      if (confirm.kind === "restore" && confirm.membership) {
        await platformApi.restoreMembership(confirm.membership.id);
        setUser(await platformApi.user(user.id));
      }
      toast.success(t("platformAdmin.changeSaved", "Change saved."));
      setConfirm(null);
    } catch (err: unknown) {
      const first = err instanceof PlatformApiError ? Object.values(err.errors ?? {}).find((messages) => messages[0])?.[0] : undefined;
      toast.error(first || (err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.changeRejected", "The change was rejected.")));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const addRole = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || !clinicId) return;
    setBusy(true);
    setRoleErrors({});
    try {
      await platformApi.addClinicMember(clinicId, { user_id: user.id, role: newRole });
      setUser(await platformApi.user(user.id));
      setClinicQuery("");
      setClinicId("");
      setClinicChoices([]);
      toast.success(t("platformAdmin.roleAddedForClinic", "Role added for that clinic."));
    } catch (err: unknown) {
      if (err instanceof PlatformApiError && err.status === 422 && err.errors && Object.keys(err.errors).length > 0) {
        setRoleErrors(err.errors);
      } else {
        toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.couldNotAddRole", "Could not add this role."));
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingBlock />;
  if (error || !user) return <ErrorBlock message={error || t("platformAdmin.userNotFound", "User not found.")} onRetry={load} />;
  const memberships = Array.isArray(user.memberships) ? user.memberships : [];
  const activity = (user.phone
    ? t("platformAdmin.userActivityPhone", "{email} · {phone} · created {created} · last activity {activity}").replace("{phone}", user.phone)
    : t("platformAdmin.userActivity", "{email} · created {created} · last activity {activity}"))
    .replace("{email}", user.email)
    .replace("{created}", formatWhen(user.created_at, locale))
    .replace("{activity}", formatWhen(user.last_activity_at, locale));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/users" className="text-sm text-brand-600">{t("platformAdmin.users", "Users")}</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{user.name}</h1>
          <StatusBadge value={user.is_active} />
        </div>
        <p className="text-sm text-gray-500">{activity}</p>
      </div>
      <Panel title={t("platformAdmin.account", "Account")}>
        <p className="mb-3 text-sm text-gray-500">{t("platformAdmin.accountHint", "Deactivating this account signs them out everywhere. It does not delete their clinic records. The last active owner of a clinic cannot be deactivated.")}</p>
        <div className="flex flex-wrap gap-2">
          {user.is_active ? (
            <Button size="sm" className={dangerButtonClassName} onClick={() => setConfirm({ kind: "deactivate" })}>{t("platformAdmin.deactivateUser", "Deactivate user")}</Button>
          ) : (
            <Button size="sm" onClick={() => setConfirm({ kind: "activate" })}>{t("platformAdmin.activateUser", "Activate user")}</Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setConfirm({ kind: "sessions" })}>{t("platformAdmin.revokeSessions", "Revoke sessions")}</Button>
        </div>
      </Panel>
      <Panel title={t("platformAdmin.notesTitle", "Notes")}><IssueList issues={user.issues ?? []} /></Panel>
      <Panel title={t("platformAdmin.addClinicRole", "Add a clinic role")}>
        <p className="mb-3 text-sm text-gray-500">{t("platformAdmin.addClinicRoleHint", "Assign owner, doctor, or receptionist for one clinic. Other clinics keep their own roles.")}</p>
        <form onSubmit={(event) => void addRole(event)} className="grid gap-3 md:grid-cols-2">
          <FormField label={t("platformAdmin.searchClinicField", "Search clinic")}>
            <Field placeholder={t("platformAdmin.searchClinicField", "Search clinic")} value={clinicQuery} onChange={(event) => { setClinicQuery(event.target.value); setClinicId(""); }} aria-label={t("platformAdmin.searchClinicField", "Search clinic")} />
          </FormField>
          <FormField label={t("platformAdmin.selectClinic", "Select a clinic")} required error={roleErrors.clinic_id}>
            <Select value={clinicId} onChange={(event) => setClinicId(event.target.value)} required aria-label={t("platformAdmin.selectClinic", "Select a clinic")}>
              <option value="">{t("platformAdmin.selectClinic", "Select a clinic")}</option>
              {clinicChoices.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
            </Select>
          </FormField>
          <FormField label={t("platformAdmin.role", "Role")} error={roleErrors.role}>
            <Select value={newRole} onChange={(event) => setNewRole(event.target.value)} aria-label={t("platformAdmin.role", "Role")}>
              {clinicRoles.map((role) => <option key={role} value={role}>{getEnumLabel("role", role, locale)}</option>)}
            </Select>
          </FormField>
          <Button size="sm" disabled={busy || !clinicId}>{t("platformAdmin.addRoleButton", "Add role")}</Button>
        </form>
      </Panel>
      <Panel title={t("platformAdmin.clinicMemberships", "Clinic memberships")}>
        {memberships.length === 0 ? <p className="text-sm text-gray-500">{t("platformAdmin.noClinicMemberships", "This user has no clinic memberships.")}</p> : (
          <ul className="space-y-4">
            {memberships.map((member) => {
              const roles = member.effective_roles.map((role) => getEnumLabel("role", role, locale)).join(t("platformAdmin.roleSeparator", ", ")) || t("platformAdmin.noRole", "No role");
              const accountRole = member.user?.account_role ? getEnumLabel("role", member.user.account_role, locale) : "—";
              return (
                <li key={`${member.id}-${roleReset}`} className="rounded-xl border border-gray-100 p-3 dark:border-gray-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link href={`/admin/clinics/${member.clinic?.id}`} className="font-medium text-brand-600">{member.clinic?.name ?? t("platformAdmin.clinicFallback", "Clinic")}</Link>
                      <p className="text-xs text-gray-500">{t("platformAdmin.effectiveRoleLine", "Effective role in this clinic: {roles} · account role {accountRole}").replace("{roles}", roles).replace("{accountRole}", accountRole)}</p>
                    </div>
                    <StatusBadge value={member.is_active} label={member.is_active ? t("platformAdmin.badgeActiveMembership", "Active membership") : t("platformAdmin.revoked", "Revoked")} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Select defaultValue={member.effective_roles[0] ?? "doctor"} onChange={(event) => setConfirm({ kind: "role", membership: member, role: event.target.value })} aria-label={t("platformAdmin.changeClinicRole", "Change clinic role")}>
                      {clinicRoles.map((role) => <option key={role} value={role}>{getEnumLabel("role", role, locale)}</option>)}
                    </Select>
                    {member.is_active ? (
                      <Button size="sm" className={dangerButtonClassName} onClick={() => setConfirm({ kind: "revoke", membership: member })}>{t("platformAdmin.revokeAccess", "Revoke access")}</Button>
                    ) : (
                      <Button size="sm" onClick={() => setConfirm({ kind: "restore", membership: member })}>{t("platformAdmin.restore", "Restore")}</Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <ConfirmDialog
        open={confirm !== null}
        title={t("platformAdmin.confirmChange", "Confirm this change")}
        warning={warningFor(confirm, t, locale)}
        confirmLabel={t("platformAdmin.confirm", "Confirm")}
        tone={confirm?.kind === "activate" || confirm?.kind === "role" || confirm?.kind === "restore" ? "primary" : "danger"}
        busy={busy}
        onConfirm={() => void run()}
        onClose={() => { setConfirm(null); setRoleReset((value) => value + 1); }}
      />
    </div>
  );
}

function warningFor(
  confirm: { kind: string; membership?: MembershipRecord; role?: string } | null,
  t: (path: string, fallback?: string) => string,
  locale: Locale,
): string {
  if (!confirm) return "";
  if (confirm.kind === "deactivate") return t("platformAdmin.warnDeactivate", "This signs the user out and blocks future sign-in. If they are the only active owner of a clinic, the server will reject the change.");
  if (confirm.kind === "activate") return t("platformAdmin.warnActivate", "This restores the account. Clinic memberships that were revoked stay revoked.");
  if (confirm.kind === "sessions") return t("platformAdmin.warnSessions", "Existing sessions for this user will stop working. Their clinic roles stay the same.");
  const clinic = confirm.membership?.clinic?.name ?? t("platformAdmin.unknownClinic", "the clinic");
  if (confirm.kind === "revoke") return t("platformAdmin.warnRevoke", "Revoke access to {clinic}? The membership is kept so it can be restored. The last owner cannot be revoked.").replace("{clinic}", clinic);
  if (confirm.kind === "restore") return t("platformAdmin.warnRestore", "Restore access to {clinic}?").replace("{clinic}", clinic);
  const role = confirm.role ? getEnumLabel("role", confirm.role, locale) : "";
  return t("platformAdmin.warnRole", "Change the role in {clinic} to {role}? This does not change their role in any other clinic. Removing the last owner is rejected.")
    .replace("{clinic}", clinic)
    .replace("{role}", role);
}
