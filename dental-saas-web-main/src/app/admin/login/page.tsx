"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { LanguageSwitcher } from "@/components/common/LanguageSwitcher";
import { ThemeToggleButton } from "@/components/common/ThemeToggleButton";
import { platformApi, platformSessionExpired, PlatformApiError } from "@/features/platform-admin/api";
import { useLocale, useToast } from "@/hooks";
import Button from "@/components/ui/button/Button";

export default function PlatformLoginPage() {
  const router = useRouter();
  const { t } = useLocale();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    setSessionExpired(platformSessionExpired());
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setFieldErrors({});
    try {
      await platformApi.login(email, password);
      router.replace("/admin");
    } catch (err: unknown) {
      if (err instanceof PlatformApiError && err.status === 422 && err.errors && Object.keys(err.errors).length > 0) {
        setFieldErrors(err.errors);
      } else {
        toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.signInFailed", "Sign in failed."));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 dark:bg-gray-900">
      <div className="w-full max-w-md">
        <div className="mb-4 flex justify-end gap-2">
          <LanguageSwitcher />
          <ThemeToggleButton />
        </div>
        <form onSubmit={(event) => void submit(event)} className="rounded-2xl border border-gray-200 bg-white p-6 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{t("platformAdmin.loginEyebrow", "Platform admin")}</p>
        <h1 className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">{t("platformAdmin.signIn", "Sign in")}</h1>
        <p className="mt-2 text-sm text-gray-500">{t("platformAdmin.loginSubtitle", "This console is for the platform administrator. Clinic owners, doctors, and receptionists cannot sign in here.")}</p>
        {sessionExpired ? (
          <p className="mt-3 text-sm text-error-600" role="status">
            {t("platformAdmin.sessionExpired", "Session expired, please sign in again.")}
          </p>
        ) : null}
        <div className="mt-5">
          <FormField label={t("platformAdmin.email", "Email")} required error={fieldErrors.email}>
            <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required autoComplete="username" className="h-11 w-full rounded-lg border border-gray-200 px-3 dark:border-gray-700 dark:bg-gray-950" />
          </FormField>
        </div>
        <div className="mt-3">
          <FormField label={t("platformAdmin.password", "Password")} required error={fieldErrors.password}>
            <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required autoComplete="current-password" className="h-11 w-full rounded-lg border border-gray-200 px-3 dark:border-gray-700 dark:bg-gray-950" />
          </FormField>
        </div>
        <div className="mt-5">
          <Button disabled={busy} className="w-full">
            {busy ? t("platformAdmin.signingIn", "Signing in...") : t("platformAdmin.signIn", "Sign in")}
          </Button>
        </div>
      </form>
      </div>
    </div>
  );
}
