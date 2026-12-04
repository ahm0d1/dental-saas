"use client";

import React from "react";
import { EmptyState } from "@/components/common/EmptyState";
import ToothSpinner from "@/components/common/ToothSpinner";
import Pagination from "@/components/tables/Pagination";
import Badge from "@/components/ui/badge/Badge";
import Button from "@/components/ui/button/Button";
import { useLocale } from "@/hooks";
import { getEnumLabel } from "@/lib/i18n/enums";
import { formatDateTime, Locale } from "@/lib/i18n/formatters";
import { PageMeta } from "./types";
import { SelectMenu, type SelectMenuOption } from "@/components/form/SelectMenu";

function statusLabel(value: string | boolean, locale: Locale): string {
  if (value === true || value === "active") return getEnumLabel("tenantStatus", "active", locale);
  if (value === false || value === "inactive" || value === "suspended") return getEnumLabel("tenantStatus", "inactive", locale);
  return getEnumLabel("tenantStatus", String(value), locale);
}

export function statusColor(status: string | boolean | null | undefined): "success" | "error" | "warning" | "info" {
  if (status === true || status === "active") return "success";
  if (status === false || status === "inactive" || status === "suspended") return "error";
  return "warning";
}

export function StatusBadge({ value, label }: { value: string | boolean; label?: string }) {
  const { locale } = useLocale();
  const text = label ?? statusLabel(value, locale);
  return (
    <Badge color={statusColor(value)} size="sm">
      {text}
    </Badge>
  );
}

export function IssueList({ issues }: { issues: { code: string; severity: string; message: string }[] }) {
  const { t } = useLocale();
  if (issues.length === 0) return <p className="text-sm text-gray-500">{t("platformAdmin.noIssues", "No configuration issues.")}</p>;
  return (
    <ul className="space-y-2">
      {issues.map((issue) => (
        <li key={issue.code} className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800">
          <span className="me-2">
            <Badge size="sm" color={issue.severity === "critical" ? "error" : issue.severity === "warning" ? "warning" : "info"}>
              {t(`platformAdmin.severity.${issue.severity}`, issue.severity)}
            </Badge>
          </span>
          {issue.code ? t(`platformAdmin.issueMessage.${issue.code}`, issue.message) : issue.message}
        </li>
      ))}
    </ul>
  );
}

export function Panel({ title, children, action }: { title?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900 md:p-5">
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title ? <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">{title}</h2> : <span />}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function LoadingBlock() {
  return (
    <div className="flex min-h-40 items-center justify-center">
      <ToothSpinner size={36} />
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useLocale();
  return (
    <div className="rounded-2xl border border-error-200 bg-error-50 p-6 text-center dark:border-error-500/30 dark:bg-error-500/10">
      <p className="text-sm text-error-700 dark:text-error-400">{message}</p>
      {onRetry && (
        <div className="mt-3">
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t("platformAdmin.tryAgain", "Try again")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function EmptyBlock({ title, description }: { title: string; description: string }) {
  return <EmptyState title={title} description={description} />;
}

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: { key: T; label: string }[];
  active: T;
  onChange: (key: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-800">
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`tab-${tab.key}`}
            aria-selected={selected}
            aria-controls={`tabpanel-${tab.key}`}
            onClick={() => onChange(tab.key)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              selected
                ? "border-brand-500 text-brand-600 dark:text-brand-400"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export { ConfirmDialog, dangerButtonClassName } from "@/components/ui/confirm-dialog";

export function Filters({ children }: { children: React.ReactNode }) {
  return <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">{children}</div>;
}

export const adminFieldClassName =
  "h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

export function Field(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${adminFieldClassName} ${props.className ?? ""}`} />;
}

function optionText(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(optionText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return optionText(node.props.children);
  return "";
}

function optionsFromChildren(children: React.ReactNode): SelectMenuOption[] {
  const options: SelectMenuOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child) || child.type !== "option") return;
    const props = child.props as { value?: string | number; disabled?: boolean; children?: React.ReactNode };
    options.push({
      value: props.value == null ? "" : String(props.value),
      label: optionText(props.children).trim(),
      disabled: props.disabled,
    });
  });
  return options;
}

export function Select({
  value,
  defaultValue,
  onChange,
  children,
  disabled,
  required,
  id,
  name,
  className,
  "aria-label": ariaLabel,
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  children?: React.ReactNode;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <SelectMenu
      value={value}
      defaultValue={typeof defaultValue === "string" ? defaultValue : undefined}
      onChange={onChange ?? (() => {})}
      options={optionsFromChildren(children)}
      disabled={disabled}
      required={required}
      id={id}
      name={name}
      className={className}
      aria-label={ariaLabel}
    />
  );
}

export function Pager({ meta, onPage }: { meta: PageMeta | null; onPage: (page: number) => void }) {
  const { t, formatNumber } = useLocale();
  if (!meta) return null;
  return (
    <div className="mt-4 flex items-center justify-between gap-3">
      <p className="text-xs text-gray-500">
        {t("platformAdmin.recordCount", "Total: {count}").replace("{count}", formatNumber(meta.total))}
      </p>
      <Pagination currentPage={meta.current_page} totalPages={meta.last_page} onPageChange={onPage} />
    </div>
  );
}

export function formatWhen(value: string | null | undefined, locale: Locale): string {
  return formatDateTime(value, locale);
}
