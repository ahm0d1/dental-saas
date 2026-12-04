"use client";

import React from "react";
import Link from "next/link";
import { useLocale, usePermissions } from "@/hooks";
import { InventoryItem } from "@/types";
import { expiryBadgeLabelKey } from "@/features/inventory/utils/inventoryExpiryLabels";
import { AlertIcon, BoxCubeIcon } from "@/icons";
import {
  INVENTORY_ALERTS_PREVIEW_LIMIT,
  getInventoryAlertsTotalCount,
  inventoryAlertsOverflowCount,
  inventoryAlertsUsesDualColumns,
  shouldShowInventoryAlertsCard,
} from "./inventoryAlertsCardUtils";

interface InventoryAlertsCardProps {
  lowStockItems: InventoryItem[];
  expiryAlertItems: InventoryItem[];
  isLoading: boolean;
}

function SectionHeader({
  dotClass,
  title,
  count,
  viewAllHref,
  viewAllLabel,
}: {
  dotClass: string;
  title: string;
  count: number;
  viewAllHref: string;
  viewAllLabel: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 mb-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden />
        <h5 className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">{title}</h5>
        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200">
          {count}
        </span>
      </div>
      <Link
        href={viewAllHref}
        className="text-[11px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 shrink-0"
      >
        {viewAllLabel}
      </Link>
    </div>
  );
}

function LowStockSection({
  items,
  viewAllLabel,
  moreLabel,
}: {
  items: InventoryItem[];
  viewAllLabel: string;
  moreLabel: (n: number) => string;
}) {
  const { t, formatNumber } = useLocale();
  const shown = items.slice(0, INVENTORY_ALERTS_PREVIEW_LIMIT);
  const overflow = inventoryAlertsOverflowCount(items.length);

  return (
    <section className="min-w-0">
      <SectionHeader
        dotClass="bg-rose-500"
        title={t("dashboard.inventoryAlerts.lowStockTitle", "Low stock")}
        count={items.length}
        viewAllHref="/inventory?low_stock=true"
        viewAllLabel={viewAllLabel}
      />
      <ul className="space-y-1.5">
        {shown.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-2 rounded-md border border-gray-100 bg-gray-50/80 px-2 py-1.5 dark:border-gray-700 dark:bg-gray-900/40"
          >
            <span className="text-xs font-medium text-gray-800 dark:text-gray-100 truncate">{item.name}</span>
            <span className="text-[10px] font-mono text-rose-600 dark:text-rose-400 shrink-0">
              {formatNumber(item.current_quantity)}
              <span className="text-gray-400 dark:text-gray-500">
                {" / "}
                {item.minimum_threshold != null ? formatNumber(item.minimum_threshold) : "0"} {item.unit}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {overflow > 0 && (
        <Link
          href="/inventory?low_stock=true"
          className="mt-1.5 inline-block text-[11px] font-semibold text-gray-500 hover:text-brand-600 dark:text-gray-400"
        >
          {moreLabel(overflow)}
        </Link>
      )}
    </section>
  );
}

function ExpirySection({
  items,
  viewAllLabel,
  moreLabel,
}: {
  items: InventoryItem[];
  viewAllLabel: string;
  moreLabel: (n: number) => string;
}) {
  const { t } = useLocale();
  const shown = items.slice(0, INVENTORY_ALERTS_PREVIEW_LIMIT);
  const overflow = inventoryAlertsOverflowCount(items.length);

  return (
    <section className="min-w-0">
      <SectionHeader
        dotClass="bg-amber-500"
        title={t("dashboard.inventoryAlerts.expiryTitle", "Expiring & expired")}
        count={items.length}
        viewAllHref="/inventory?expiry=alert"
        viewAllLabel={viewAllLabel}
      />
      <ul className="space-y-1.5">
        {shown.map((item) => {
          const labelKey = expiryBadgeLabelKey(item);
          const isExpired = item.is_expired;

          return (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-md border border-gray-100 bg-gray-50/80 px-2 py-1.5 dark:border-gray-700 dark:bg-gray-900/40"
            >
              <div className="min-w-0">
                <span className="text-xs font-medium text-gray-800 dark:text-gray-100 truncate block">
                  {item.name}
                </span>
                <span className="text-[10px] text-gray-500 dark:text-gray-400">{item.expiry_date}</span>
              </div>
              {labelKey && (
                <span
                  className={`shrink-0 px-1.5 py-0.5 text-[10px] font-bold rounded-full ${
                    isExpired
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-200"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                  }`}
                >
                  {labelKey === "expired"
                    ? t("inventory.expiryBadge.expired", "Expired")
                    : labelKey === "today"
                      ? t("inventory.expiryBadge.today", "Expires today")
                      : t("inventory.expiryBadge.inDays", "In {{days}} days").replace(
                          "{{days}}",
                          String(item.days_to_expiry ?? 0)
                        )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {overflow > 0 && (
        <Link
          href="/inventory?expiry=alert"
          className="mt-1.5 inline-block text-[11px] font-semibold text-gray-500 hover:text-brand-600 dark:text-gray-400"
        >
          {moreLabel(overflow)}
        </Link>
      )}
    </section>
  );
}

export const InventoryAlertsCard: React.FC<InventoryAlertsCardProps> = ({
  lowStockItems,
  expiryAlertItems,
  isLoading,
}) => {
  const { t } = useLocale();
  const { canViewInventoryAlerts } = usePermissions();

  const viewAllLabel = t("dashboard.inventoryAlerts.viewAll", "View all");
  const moreLabel = (n: number) =>
    t("dashboard.inventoryAlerts.moreCount", "+{{count}} more").replace("{{count}}", String(n));

  if (
    !shouldShowInventoryAlertsCard(canViewInventoryAlerts, isLoading, lowStockItems, expiryAlertItems)
  ) {
    return null;
  }

  if (isLoading) {
    return (
      <div className="animate-pulse rounded-md border border-gray-200 bg-surface p-4 shadow-theme-xs dark:border-gray-700 dark:bg-gray-800">
        <div className="w-48 h-4 bg-gray-200 rounded dark:bg-gray-700 mb-3" />
        <div className="h-16 w-full rounded-lg bg-gray-100 dark:bg-gray-700" />
      </div>
    );
  }

  const totalCount = getInventoryAlertsTotalCount(lowStockItems, expiryAlertItems);
  const dual = inventoryAlertsUsesDualColumns(lowStockItems.length, expiryAlertItems.length);
  const showLow = lowStockItems.length > 0;
  const showExpiry = expiryAlertItems.length > 0;

  return (
    <div className="rounded-md border border-gray-200 bg-surface p-4 shadow-theme-xs dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            <AlertIcon className="h-6 w-6 fill-current" />
          </span>
          <h4 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <span>{t("dashboard.inventoryAlerts.title", "Inventory alerts")}</span>
            <span
              data-testid="inventory-alerts-total"
              className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-200"
            >
              {totalCount}
            </span>
          </h4>
        </div>
        <Link
          href="/inventory"
          className="inline-flex items-center gap-1.5 self-start rounded-md bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors duration-150 hover:bg-gray-200 motion-reduce:transition-none dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600 sm:self-auto"
        >
          <BoxCubeIcon className="h-6 w-6 fill-current" />
          <span>{t("dashboard.inventoryAlerts.manageInventory", "Manage inventory")}</span>
        </Link>
      </div>

      <div className={dual ? "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-1" : "grid grid-cols-1"}>
        {showLow && (
          <LowStockSection items={lowStockItems} viewAllLabel={viewAllLabel} moreLabel={moreLabel} />
        )}
        {showExpiry && (
          <ExpirySection items={expiryAlertItems} viewAllLabel={viewAllLabel} moreLabel={moreLabel} />
        )}
      </div>
    </div>
  );
};
