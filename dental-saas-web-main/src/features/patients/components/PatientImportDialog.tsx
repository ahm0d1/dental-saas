"use client";

import React, { useId, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ApiError } from "@/lib/api";
import { useEnumLabels, useLocale } from "@/hooks";
import {
  PatientImportPreview,
  PatientImportResult,
  patientsApi,
} from "../api/patientsApi";

type Phase = "idle" | "uploading" | "preview" | "importing" | "done" | "error";

interface PatientImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function idempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `import-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function PatientImportDialog({ isOpen, onClose, onImported }: PatientImportDialogProps) {
  const { t } = useLocale();
  const { getLabel } = useEnumLabels();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const confirming = useRef(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PatientImportPreview | null>(null);
  const [result, setResult] = useState<PatientImportResult | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);

  const busy = phase === "uploading" || phase === "importing";

  function reset(): void {
    setPhase("idle");
    setError(null);
    setPreview(null);
    setResult(null);
    setJobId(null);
    setDragOver(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function close(): Promise<void> {
    if (busy) return;
    const current = jobId;
    reset();
    onClose();
    if (current && phase === "preview") {
      try {
        await patientsApi.cancelImport(current);
      } catch {
        // The preview expires on its own.
      }
    }
  }

  async function downloadTemplate(): Promise<void> {
    try {
      const file = await patientsApi.downloadImportTemplate();
      saveBlob(file.blob, file.filename);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t("patients.import.failed", "The import could not be completed."));
    }
  }

  async function start(file: File): Promise<void> {
    if (busy) return;
    setError(null);
    setResult(null);
    setPreview(null);
    setPhase("uploading");
    try {
      const next = await patientsApi.previewImport(file);
      setPreview(next);
      setJobId(next.job_id);
      setPhase("preview");
    } catch (caught) {
      setPhase("error");
      setError(caught instanceof ApiError ? caught.message : t("patients.import.failed", "The import could not be completed."));
    }
  }

  async function switchOrder(order: "DMY" | "MDY"): Promise<void> {
    if (!jobId || busy || preview?.date_order === order) return;
    setPhase("uploading");
    setError(null);
    try {
      const next = await patientsApi.reinterpretImport(jobId, order);
      setPreview(next);
      setPhase("preview");
    } catch (caught) {
      setPhase("preview");
      setError(caught instanceof ApiError ? caught.message : t("patients.import.failed", "The import could not be completed."));
    }
  }

  async function confirm(): Promise<void> {
    if (!jobId || !preview || confirming.current || preview.counts.valid < 1) return;
    confirming.current = true;
    setPhase("importing");
    setError(null);
    try {
      const next = await patientsApi.confirmImport(jobId, idempotencyKey());
      setResult(next);
      setPhase("done");
      onImported();
    } catch (caught) {
      setPhase("error");
      setError(caught instanceof ApiError ? caught.message : t("patients.import.failed", "The import could not be completed."));
    } finally {
      confirming.current = false;
    }
  }

  async function downloadErrors(): Promise<void> {
    if (!jobId) return;
    try {
      const file = await patientsApi.downloadImportErrors(jobId);
      saveBlob(file.blob, file.filename);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t("patients.import.failed", "The import could not be completed."));
    }
  }

  const statusText =
    phase === "uploading"
      ? t("patients.import.checking", "Uploading and checking the workbook…")
      : phase === "importing"
        ? t("patients.import.importing", "Importing patients…")
        : phase === "done"
          ? t("patients.import.done", "Import finished.")
          : phase === "error"
            ? error
            : phase === "preview"
              ? preview?.sheet_message
              : t("patients.import.ready", "Choose an Excel .xlsx file.");

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        void close();
      }}
      busy={busy}
      title={t("patients.import.title", "Import patients from Excel")}
      description={t("patients.import.description", "Each row is one patient: name, phone, address, and age or date of birth.")}
      className="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              void downloadTemplate();
            }}
            className="inline-flex items-center justify-center rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            {t("patients.import.template", "Download template")}
          </button>
          {phase === "preview" && preview && (
            <button
              type="button"
              disabled={busy || preview.counts.valid < 1}
              onClick={() => {
                void confirm();
              }}
              className="inline-flex items-center justify-center rounded-md bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t("patients.import.importRows", "Import {count} valid rows").replace("{count}", String(preview.counts.valid))}
            </button>
          )}
          {phase === "done" && result?.error_report && (
            <button
              type="button"
              onClick={() => {
                void downloadErrors();
              }}
              className="inline-flex items-center justify-center rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {t("patients.import.downloadErrors", "Download error report")}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void close();
            }}
            className="inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-60 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            {phase === "preview"
              ? t("patients.import.cancel", "Cancel")
              : t("common.close", "Close")}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-gray-300" aria-live="polite">
          {statusText}
        </p>
        {error && phase !== "error" && (
          <p className="text-sm text-error-600" role="alert">
            {error}
          </p>
        )}

        {phase !== "done" && (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void start(file);
            }}
            className={`rounded-lg border border-dashed p-6 text-center ${dragOver ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-gray-300 dark:border-gray-700"}`}
          >
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept=".xlsx"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void start(file);
              }}
            />
            <label htmlFor={inputId} className="cursor-pointer text-sm font-medium text-brand-600">
              {t("patients.import.browse", "Choose an .xlsx file")}
            </label>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {t("patients.import.drop", "or drop it here. The server checks the file, not just the name.")}
            </p>
          </div>
        )}

        {preview && phase !== "idle" && (
          <div className="space-y-3">
            <p className="text-sm text-gray-700 dark:text-gray-200">
              {preview.file ? `${preview.file}. ` : ""}
              {t("patients.import.summary", "{valid} valid, {errors} with errors, {duplicates} duplicates")
                .replace("{valid}", String(preview.counts.valid))
                .replace("{errors}", String(preview.counts.errors))
                .replace("{duplicates}", String(preview.counts.duplicates))}
            </p>
            {preview.warnings.map((warning) => (
              <p key={warning} className="text-sm text-gray-700 dark:text-gray-200">
                {warning}
              </p>
            ))}
            {preview.date_order_assumed && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-gray-600 dark:text-gray-300">
                  {preview.date_order === "MDY"
                    ? t("patients.import.readMdy", "Dates read as MM/DD/YYYY")
                    : t("patients.import.readDmy", "Dates read as DD/MM/YYYY")}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void switchOrder(preview.date_order === "DMY" ? "MDY" : "DMY");
                  }}
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200"
                >
                  {preview.date_order === "DMY"
                    ? t("patients.import.switchMdy", "Read as month/day/year")
                    : t("patients.import.switchDmy", "Read as day/month/year")}
                </button>
              </div>
            )}
            {preview.groups.length > 0 && (
              <ul className="list-disc space-y-1 ps-5 text-sm text-gray-700 dark:text-gray-200">
                {preview.groups.map((group) => (
                  <li key={group.code}>{group.label}</li>
                ))}
              </ul>
            )}
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-start text-gray-500">
                    <th className="px-2 py-1 text-start">{t("patients.import.row", "Row")}</th>
                    <th className="px-2 py-1 text-start">{t("patients.fullName", "Name")}</th>
                    <th className="px-2 py-1 text-start">{t("patients.phone", "Phone")}</th>
                    <th className="px-2 py-1 text-start">{t("patients.address", "Address")}</th>
                    <th className="px-2 py-1 text-start">{t("patients.age", "Age")}</th>
                    <th className="px-2 py-1 text-start">{t("patients.gender", "Gender")}</th>
                    <th className="px-2 py-1 text-start">{t("patients.import.status", "Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.preview.map((row) => (
                    <tr key={row.row} className="border-t border-gray-100 dark:border-gray-800">
                      <td className="px-2 py-1">{row.row}</td>
                      <td className="px-2 py-1">{row.name}</td>
                      <td className="px-2 py-1" dir="ltr">{row.phone}</td>
                      <td className="px-2 py-1">{row.address}</td>
                      <td className="px-2 py-1">{row.age}</td>
                      <td className="px-2 py-1">
                        {row.gender === "male" || row.gender === "female" ? getLabel("gender", row.gender) : row.gender}
                      </td>
                      <td className="px-2 py-1">
                        {row.status === "valid"
                          ? t("patients.import.valid", "Valid")
                          : row.status === "duplicate"
                            ? t("patients.import.duplicate", "Duplicate")
                            : t("patients.import.rowError", "Needs a fix")}
                        {row.issues.map((issue) => (
                          <span key={`${row.row}-${issue.column}-${issue.message}`} className="mt-1 block text-xs text-gray-500">
                            {issue.message} {issue.fix}
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.error_total > preview.errors.length && (
              <p className="text-sm text-gray-500">
                {t("patients.import.moreErrors", "Showing {shown} of {total} problems.")
                  .replace("{shown}", String(preview.errors.length))
                  .replace("{total}", String(preview.error_total))}
              </p>
            )}
          </div>
        )}

        {phase === "done" && result && (
          <div className="space-y-2 text-sm text-gray-700 dark:text-gray-200">
            <p>
              {t("patients.import.result", "Created {created}. Skipped {skipped} duplicates. {failed} rows were not imported.")
                .replace("{created}", String(result.created))
                .replace("{skipped}", String(result.skipped_duplicates))
                .replace("{failed}", String(result.failed))}
            </p>
            {result.age_notice && <p>{result.age_notice}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
