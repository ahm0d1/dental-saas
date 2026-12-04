"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { createContext, useContext, useEffect, useState } from "react";
import { LanguageSwitcher } from "@/components/common/LanguageSwitcher";
import { ThemeToggleButton } from "@/components/common/ThemeToggleButton";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import { platformApi, platformToken, PlatformApiError } from "./api";
import { PlatformAdmin } from "./types";

interface PlatformSession {
  admin: PlatformAdmin;
  logout: () => Promise<void>;
}

const PlatformSessionContext = createContext<PlatformSession | null>(null);

export function usePlatformSession(): PlatformSession {
  const session = useContext(PlatformSessionContext);
  if (!session) throw new Error("Platform session is unavailable.");
  return session;
}

const links = [
  { href: "/admin", labelKey: "platformAdmin.dashboard", fallback: "Dashboard" },
  { href: "/admin/clinics", labelKey: "platformAdmin.clinics", fallback: "Clinics" },
  { href: "/admin/users", labelKey: "platformAdmin.users", fallback: "Users" },
  { href: "/admin/audit-logs", labelKey: "platformAdmin.auditLogs", fallback: "Audit logs" },
  { href: "/admin/whatsapp", labelKey: "platformAdmin.whatsapp", fallback: "WhatsApp" },
];

export function PlatformAdminApp({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLocale();
  const isLogin = pathname === "/admin/login";
  const [admin, setAdmin] = useState<PlatformAdmin | null>(null);
  const [loading, setLoading] = useState(!isLogin);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return platformToken.onUnauthorized(() => {
      setAdmin(null);
      setError(null);
      router.replace("/admin/login");
    });
  }, [router]);

  useEffect(() => {
    if (isLogin) return;
    let cancelled = false;
    const token = platformToken.get();
    if (!token) {
      router.replace("/admin/login");
      return;
    }
    platformApi.me().then((next) => {
      if (!cancelled) setAdmin(next);
    }).catch((err: unknown) => {
      platformToken.clear();
      if (cancelled) return;
      if (err instanceof PlatformApiError && (err.status === 401 || err.status === 403)) {
        router.replace("/admin/login");
        return;
      }
      setError(err instanceof PlatformApiError ? err.message : "");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isLogin, router]);

  if (isLogin) return <>{children}</>;

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 dark:bg-gray-900">
        <p className="text-sm text-error-600 dark:text-error-400">{error || t("platformAdmin.sessionError", "Unable to verify the platform session.")}</p>
      </div>
    );
  }

  if (loading || !admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-gray-900">
        <ToothSpinner size={40} />
      </div>
    );
  }

  const logout = async () => {
    try {
      await platformApi.logout();
    } catch {
      // A 401 already cleared the token and dropped this session.
    }
    setAdmin(null);
    router.replace("/admin/login");
  };

  return (
    <PlatformSessionContext.Provider value={{ admin, logout }}>
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 lg:flex">
        <aside className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:w-64 lg:border-b-0 lg:border-e">
          <div className="px-5 py-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-400">{t("platformAdmin.platform", "Platform")}</p>
              <div className="flex shrink-0 gap-2">
                <LanguageSwitcher />
                <ThemeToggleButton />
              </div>
            </div>
            <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{t("platformAdmin.superAdmin", "Super Admin")}</h1>
            <p className="mt-1 truncate text-xs text-gray-500">{admin.email}</p>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:block lg:space-y-1 lg:px-3 lg:pb-6">
            {links.map((link) => {
              const active = link.href === "/admin" ? pathname === "/admin" : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-blue-light-300" : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"}`}
                >
                  {t(link.labelKey, link.fallback)}
                </Link>
              );
            })}
            <button type="button" onClick={() => void logout()} className="block w-full rounded-lg px-3 py-2 text-start text-sm text-gray-500">
              {t("platformAdmin.signOut", "Sign out")}
            </button>
          </nav>
        </aside>
        <main className="flex-1 p-4 md:p-6">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </PlatformSessionContext.Provider>
  );
}
