"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import ToothSpinner from "@/components/common/ToothSpinner";
import { ErrorState } from "@/components/common/ErrorState";
import { useLocale, usePermissions } from "@/hooks";
import { formatFileSize } from "@/lib/i18n/formatters";
import { ApiError } from "@/lib/api";
import { DocsIcon, FileIcon, TrashBinIcon } from "@/icons";
import { xrayAttachmentsApi, XrayAttachment } from "../api/xrayAttachmentsApi";
import {
  isXrayImageMime,
  validateXrayFile,
  XRAY_FILE_INPUT_ACCEPT,
  XrayFileValidationKey,
} from "../utils/xrayFileValidation";
import { useConfirm } from "@/components/ui/confirm-dialog";

export type PendingXrayFile = {
  id: string;
  file: File;
  previewUrl: string | null;
};

export type XrayUploadStatus = "pending" | "uploading" | "done" | "failed";

export type XrayUploadProgressItem = {
  id: string;
  fileName: string;
  status: XrayUploadStatus;
  error?: string;
};

interface PatientXrayScansSectionProps {
  /** When set, loads and manages attachments for this patient. When omitted, local pending files only. */
  patientId?: string;
  pendingFiles?: PendingXrayFile[];
  onPendingFilesChange?: (files: PendingXrayFile[]) => void;
  uploadProgress?: XrayUploadProgressItem[];
  className?: string;
  showHeading?: boolean;
  /** Show a clickable drag & drop area instead of the heading row + "Add files" button. */
  dropzone?: boolean;
}

function newPendingId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function validationMessage(t: (key: string, fallback: string) => string, key: XrayFileValidationKey): string {
  if (key === "invalidType") {
    return t(
      "patients.xrayInvalidType",
      "Only JPEG, PNG, and PDF files are allowed.",
    );
  }
  return t("patients.xrayTooLarge", "Each file must be 10 MB or smaller.");
}

export const PatientXrayScansSection: React.FC<PatientXrayScansSectionProps> = ({
  patientId,
  pendingFiles = [],
  onPendingFilesChange,
  uploadProgress,
  className = "",
  showHeading = true,
  dropzone = false,
}) => {
  const { t, locale } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { canCreateToothRecord } = usePermissions();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isDeferredMode = !patientId;
  const canManage = canCreateToothRecord;

  const [attachments, setAttachments] = useState<XrayAttachment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [uploadingIds, setUploadingIds] = useState<Set<string>>(new Set());
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());

  const fetchAttachments = useCallback(async () => {
    if (!patientId) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const items = await xrayAttachmentsApi.list(patientId);
      setAttachments(items);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : t("patients.xrayLoadError", "Failed to load X-ray files."));
    } finally {
      setIsLoading(false);
    }
  }, [patientId, t]);

  useEffect(() => {
    if (patientId && canManage) {
      void fetchAttachments();
    }
  }, [patientId, canManage, fetchAttachments]);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList?.length || !canManage) return;

    setPickerError(null);
    const accepted: PendingXrayFile[] = [];
    const errors: string[] = [];

    Array.from(fileList).forEach((file) => {
      const validation = validateXrayFile(file);
      if (validation) {
        errors.push(`${file.name}: ${validationMessage(t, validation)}`);
        return;
      }
      const previewUrl = isXrayImageMime(file.type) ? URL.createObjectURL(file) : null;
      accepted.push({ id: newPendingId(), file, previewUrl });
    });

    if (errors.length > 0) {
      setPickerError(errors.join(" "));
    }

    if (accepted.length === 0) return;

    if (isDeferredMode && onPendingFilesChange) {
      onPendingFilesChange([...pendingFiles, ...accepted]);
      return;
    }

    if (patientId) {
      void uploadFilesImmediately(accepted);
    }
  };

  const uploadFilesImmediately = async (items: PendingXrayFile[]) => {
    if (!patientId) return;

    for (const item of items) {
      setUploadingIds((prev) => new Set(prev).add(item.id));
      try {
        const created = await xrayAttachmentsApi.upload(patientId, item.file);
        setAttachments((prev) => [created, ...prev]);
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      } catch (err) {
        const message =
          err instanceof ApiError ? err.message : t("patients.xrayUploadFailed", "Upload failed.");
        setPickerError(`${item.file.name}: ${message}`);
      } finally {
        setUploadingIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    }
  };

  const removePending = (id: string) => {
    if (!onPendingFilesChange) return;
    const target = pendingFiles.find((f) => f.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    onPendingFilesChange(pendingFiles.filter((f) => f.id !== id));
  };

  const handleDelete = async (attachment: XrayAttachment) => {
    if (!patientId) return;
    const confirmed = await confirm({
      title: t("patients.xrayDeleteConfirm", "Remove this X-ray / scan file? This cannot be undone."),
      confirmLabel: t("common.remove", "Remove"),
    });
    if (!confirmed) return;

    setDeletingIds((prev) => new Set(prev).add(attachment.id));
    try {
      await xrayAttachmentsApi.delete(patientId, attachment.id);
      setAttachments((prev) => prev.filter((a) => a.id !== attachment.id));
    } catch (err) {
      setPickerError(
        err instanceof ApiError ? err.message : t("patients.xrayDeleteFailed", "Failed to delete file."),
      );
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(attachment.id);
        return next;
      });
    }
  };

  if (!canManage) {
    return (
      <div className={`rounded-lg border border-dashed border-gray-200 dark:border-gray-800 p-4 ${className}`}>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t(
            "patients.xrayRestricted",
            "X-ray and scan uploads are available to doctors and clinic owners.",
          )}
        </p>
      </div>
    );
  }

  const showDeferredList = isDeferredMode && pendingFiles.length > 0;
  const showProgress = uploadProgress && uploadProgress.length > 0;

  const fileInput = (
    <input
      ref={inputRef}
      id={inputId}
      type="file"
      multiple
      accept={XRAY_FILE_INPUT_ACCEPT}
      className="sr-only"
      onChange={(e) => {
        addFiles(e.target.files);
        e.target.value = "";
      }}
    />
  );

  return (
    <div className={className}>
      {confirmDialog}
      {dropzone ? (
        <>
          {fileInput}
          <label
            htmlFor={inputId}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`mb-3 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
              isDragging
                ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10"
                : "border-gray-200 bg-gray-50 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-brand-500/50"
            }`}
          >
            <FileIcon className="size-6 text-gray-400 dark:text-gray-500" />
            <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
              {t("patients.xrayDropzone", "Drag files here or click to upload")}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {isDeferredMode
                ? t(
                    "patients.xrayDeferredHint",
                    "Files are uploaded after the patient is registered. JPEG, PNG, or PDF up to 10 MB each.",
                  )
                : t(
                    "patients.xrayManagedHint",
                    "Upload clinical imaging and scans. Links expire after a short time for security.",
                  )}
            </span>
          </label>
        </>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          {showHeading ? (
            <div>
              <h2 className="text-base font-semibold text-gray-800 dark:text-white">
                {t("patients.xraySectionTitle", "X-ray / Scans")}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {isDeferredMode
                  ? t(
                      "patients.xrayDeferredHint",
                      "Files are uploaded after the patient is registered. JPEG, PNG, or PDF up to 10 MB each.",
                    )
                  : t(
                      "patients.xrayManagedHint",
                      "Upload clinical imaging and scans. Links expire after a short time for security.",
                    )}
              </p>
            </div>
          ) : (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t(
                "patients.xrayManagedHint",
                "Upload clinical imaging and scans. Links expire after a short time for security.",
              )}
            </p>
          )}
          <div className={showHeading ? "" : "sm:ms-auto"}>
            {fileInput}
            <label
              htmlFor={inputId}
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-brand-600 bg-brand-50 rounded-lg hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-400 cursor-pointer transition-colors"
            >
              {t("patients.xrayAddFiles", "Add files")}
            </label>
          </div>
        </div>
      )}

      {pickerError && (
        <p className="mb-3 text-sm text-rose-600 dark:text-rose-400" role="alert">
          {pickerError}
        </p>
      )}

      {showProgress && (
        <ul className="mb-4 space-y-2 rounded-lg border border-gray-100 dark:border-gray-800 p-3 bg-gray-50/80 dark:bg-gray-900/40">
          {uploadProgress.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
              <span dir="ltr" className="truncate text-gray-700 dark:text-gray-300">{item.fileName}</span>
              <UploadStatusBadge status={item.status} error={item.error} t={t} />
            </li>
          ))}
        </ul>
      )}

      {showDeferredList && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-2">
          {pendingFiles.map((item) => (
            <PendingFileCard
              key={item.id}
              item={item}
              onRemove={() => removePending(item.id)}
              t={t}
              locale={locale}
            />
          ))}
        </ul>
      )}

      {patientId && (
        <>
          {isLoading && (
            <div className="flex justify-center py-8">
              <ToothSpinner size={24} />
            </div>
          )}
          {loadError && !isLoading && (
            <ErrorState message={loadError} onRetry={() => void fetchAttachments()} />
          )}
          {!isLoading && !loadError && attachments.length === 0 && (
            <p className="text-sm text-gray-500 dark:text-gray-400 italic py-2">
              {t("patients.xrayEmpty", "No X-rays or scans uploaded yet.")}
            </p>
          )}
          {!isLoading && !loadError && attachments.length > 0 && (
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {attachments.map((attachment) => (
                <AttachmentCard
                  key={attachment.id}
                  attachment={attachment}
                  isDeleting={deletingIds.has(attachment.id)}
                  onDelete={() => void handleDelete(attachment)}
                  t={t}
                />
              ))}
            </ul>
          )}
          {uploadingIds.size > 0 && (
            <p className="mt-3 text-xs text-gray-500 flex items-center gap-2">
              <ToothSpinner size={16} />
              {t("patients.xrayUploading", "Uploading…")}
            </p>
          )}
        </>
      )}
    </div>
  );
};

function UploadStatusBadge({
  status,
  error,
  t,
}: {
  status: XrayUploadStatus;
  error?: string;
  t: (key: string, fallback: string) => string;
}) {
  const labels: Record<XrayUploadStatus, string> = {
    pending: t("patients.xrayStatusPending", "Pending"),
    uploading: t("patients.xrayStatusUploading", "Uploading…"),
    done: t("patients.xrayStatusDone", "Done"),
    failed: t("patients.xrayStatusFailed", "Failed"),
  };

  const colors: Record<XrayUploadStatus, string> = {
    pending: "text-gray-500",
    uploading: "text-brand-600 dark:text-brand-400",
    done: "text-emerald-600",
    failed: "text-rose-600",
  };

  return (
    <span className={`shrink-0 text-xs font-medium ${colors[status]}`} title={error}>
      {labels[status]}
    </span>
  );
}

function PendingFileCard({
  item,
  onRemove,
  t,
  locale,
}: {
  item: PendingXrayFile;
  onRemove: () => void;
  t: (key: string, fallback: string) => string;
  locale: "en" | "ar";
}) {
  return (
    <li className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/50">
      <FilePreview mime={item.file.type} previewUrl={item.previewUrl} name={item.file.name} />
      <div className="min-w-0 flex-1">
        <p dir="ltr" className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{item.file.name}</p>
        <p className="text-xs text-gray-500">{formatFileSize(item.file.size, locale)}</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="p-2 text-gray-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
        aria-label={t("common.remove", "Remove")}
      >
        <TrashBinIcon className="w-5 h-5 fill-current" />
      </button>
    </li>
  );
}

function AttachmentCard({
  attachment,
  isDeleting,
  onDelete,
  t,
}: {
  attachment: XrayAttachment;
  isDeleting: boolean;
  onDelete: () => void;
  t: (key: string, fallback: string) => string;
}) {
  const isImage = isXrayImageMime(attachment.file_type);

  return (
    <li className="group relative flex flex-col rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden bg-white dark:bg-gray-900/50">
      <div className="aspect-video bg-gray-100 dark:bg-gray-800 flex items-center justify-center overflow-hidden">
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={attachment.temporary_url}
            alt=""
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-gray-500 p-4">
            <DocsIcon className="w-10 h-10 fill-current" />
            <span className="text-xs font-medium">{t("common.pdf", "PDF")}</span>
          </div>
        )}
      </div>
      <div className="p-3 flex items-start justify-between gap-2 border-t border-gray-100 dark:border-gray-800">
        <div className="min-w-0">
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
            {attachment.file_type.replace("image/", "").replace("application/", "").toUpperCase()}
          </p>
          <a
            href={attachment.temporary_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            {t("patients.xrayOpenFile", "Open")}
          </a>
        </div>
        <button
          type="button"
          disabled={isDeleting}
          onClick={onDelete}
          className="p-1.5 text-gray-400 hover:text-rose-600 disabled:opacity-50 rounded-md"
          aria-label={t("common.delete", "Delete")}
        >
          {isDeleting ? <ToothSpinner size={16} /> : <TrashBinIcon className="w-4 h-4 fill-current" />}
        </button>
      </div>
    </li>
  );
}

function FilePreview({
  mime,
  previewUrl,
  name,
}: {
  mime: string;
  previewUrl: string | null;
  name: string;
}) {
  if (previewUrl && isXrayImageMime(mime)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={previewUrl} alt="" className="w-12 h-12 rounded-md object-cover shrink-0 border border-gray-200 dark:border-gray-700" />
    );
  }
  if (mime === "application/pdf") {
    return (
      <div className="w-12 h-12 rounded-md bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
        <DocsIcon className="w-6 h-6 fill-current text-gray-500" />
      </div>
    );
  }
  return (
    <div className="w-12 h-12 rounded-md bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
      <FileIcon className="w-6 h-6 fill-current text-gray-500" />
    </div>
  );
}

