"use client";

import React, { createContext, useCallback, useContext, useLayoutEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ClinicThemeId } from "@/types/clinicTheme";
import { clinicApi } from "@/features/clinic/api/clinicApi";
import { applyClinicTheme } from "./applyClinicTheme";
import { parseClinicThemeId } from "./clinicThemes";

interface ClinicThemeContextValue {
  themeId: ClinicThemeId | null;
  isSaving: boolean;
  selectTheme: (themeId: ClinicThemeId) => Promise<void>;
}

const ClinicThemeContext = createContext<ClinicThemeContextValue | undefined>(undefined);

export const ClinicThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const onPlatformAdmin = pathname.startsWith("/admin");
  const { user, updateUser } = useAuth();
  const serverTheme = parseClinicThemeId(user?.tenant?.theme);
  const [themeId, setThemeId] = useState<ClinicThemeId | null>(serverTheme);
  const [isSaving, setIsSaving] = useState(false);

  useLayoutEffect(() => {
    if (!isSaving) {
      setThemeId(serverTheme);
    }
  }, [isSaving, serverTheme, user?.tenant?.id]);

  useLayoutEffect(() => {
    applyClinicTheme(onPlatformAdmin ? null : themeId);
  }, [onPlatformAdmin, themeId]);

  const selectTheme = useCallback(async (nextThemeId: ClinicThemeId) => {
    if (!user || isSaving || nextThemeId === themeId) return;

    const previous = themeId;
    setThemeId(nextThemeId);
    setIsSaving(true);

    try {
      const result = await clinicApi.updateTheme(nextThemeId);
      updateUser({
        ...user,
        tenant: user.tenant
          ? { ...user.tenant, ...result.tenant }
          : result.tenant,
      });
    } catch (error) {
      setThemeId(previous);
      throw error;
    } finally {
      setIsSaving(false);
    }
  }, [isSaving, themeId, updateUser, user]);

  return (
    <ClinicThemeContext.Provider value={{ themeId, isSaving, selectTheme }}>
      {children}
    </ClinicThemeContext.Provider>
  );
};

export function useClinicTheme(): ClinicThemeContextValue {
  const context = useContext(ClinicThemeContext);
  if (!context) {
    throw new Error("useClinicTheme must be used within a ClinicThemeProvider");
  }
  return context;
}
