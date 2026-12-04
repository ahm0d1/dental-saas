"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export type FilterValue = string | number | boolean | undefined;

export interface TableFilterConfig {
  [key: string]: FilterValue;
}

/**
 * Clean, lightweight hook to sync table and filter states with URL query parameters.
 * Prerender-friendly, zero external dependencies.
 */
export function useTableFilters<T extends TableFilterConfig>(defaults: T) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Read current filter values from searchParams, falling back to defaults
  const filters = useMemo(() => {
    const current = { ...defaults };

    Object.keys(defaults).forEach((key) => {
      const paramVal = searchParams.get(key);
      if (paramVal !== null) {
        const defaultVal = defaults[key];
        if (typeof defaultVal === "number") {
          const parsed = Number(paramVal);
          if (!isNaN(parsed)) {
            (current as Record<string, unknown>)[key] = parsed;
          }
        } else if (typeof defaultVal === "boolean") {
          (current as Record<string, unknown>)[key] = paramVal === "true" || paramVal === "1";
        } else {
          (current as Record<string, unknown>)[key] = paramVal;
        }
      }
    });

    return current as T;
  }, [searchParams, defaults]);

  // Helper to push updated query string to router
  const updateUrl = useCallback(
    (newFilters: T) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.keys(defaults).forEach((key) => params.delete(key));

      Object.entries(newFilters).forEach(([key, value]) => {
        // Only include in URL if defined, not null/empty string, and different from default
        const defaultVal = defaults[key];
        const isDefault = value === defaultVal;

        if (value !== undefined && value !== null && value !== "" && !isDefault) {
          params.set(key, String(value));
        }
      });

      const queryString = params.toString();
      const newUrl = queryString ? `${pathname}?${queryString}` : pathname;

      router.replace(newUrl, { scroll: false });
    },
    [pathname, router, defaults, searchParams]
  );

  // Set a single filter value. If key is not 'page', automatically resets page to 1
  const setFilter = useCallback(
    <K extends keyof T>(key: K, value: T[K]) => {
      const updated = { ...filters, [key]: value };

      // Auto-reset page to 1 when changing any filter other than page
      if (key !== "page" && "page" in defaults) {
        (updated as Record<string, unknown>)["page"] = defaults["page"] ?? 1;
      }

      updateUrl(updated);
    },
    [filters, defaults, updateUrl]
  );

  // Update multiple filters at once
  const setFilters = useCallback(
    (patch: Partial<T>) => {
      const updated = { ...filters, ...patch };

      // If page was not explicitly updated in the patch, reset it to 1
      if (!("page" in patch) && "page" in defaults) {
        (updated as Record<string, unknown>)["page"] = defaults["page"] ?? 1;
      }

      updateUrl(updated);
    },
    [filters, defaults, updateUrl]
  );

  // Reset all filters to default
  const resetFilters = useCallback(() => {
    updateUrl(defaults);
  }, [defaults, updateUrl]);

  return {
    filters,
    setFilter,
    setFilters,
    resetFilters,
  };
}
