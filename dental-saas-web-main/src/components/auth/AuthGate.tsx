"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useLocale } from "@/hooks";
import { apiEvents } from "@/lib/api";
import ToothSpinner from "@/components/common/ToothSpinner";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const { toast } = useToast();
  const { t } = useLocale();
  const router = useRouter();

  useEffect(() => {
    // Listen for 403 Forbidden events across all API calls in protected routes
    const unsubscribe = apiEvents.onForbidden((message) => {
      toast.error(message || t("common.forbiddenMessage", "Access Denied: You do not have permission for this action."));
    });
    return () => unsubscribe();
  }, [toast, t]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push("/signin");
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50 dark:bg-gray-900">
        <div className="flex flex-col items-center gap-3">
          <ToothSpinner size={40} />
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{t("common.loading", "Loading session...")}</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return <>{children}</>;
}
