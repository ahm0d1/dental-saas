"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { Prescription } from "@/types";
import { PrescriptionTemplate } from "../api/prescriptionsApi";
import { usePrescriptionTemplate } from "../hooks/usePrescriptionTemplate";
import {
  PrescriptionCaptureError,
  captureAndUploadSheet,
  captureSheetToBlob,
  downloadBlob,
} from "../utils/capturePrescriptionSheet";
import { PRINT_SCALE } from "../utils/prescriptionSheetLayout";
import { PrescriptionSheet } from "./PrescriptionSheet";

interface PrescriptionViewModalProps {
  prescription: Prescription | null;
  patientName: string;
  onClose: () => void;
  /** After create or edit, capture the sheet and upload it once. */
  autoUpload?: boolean;
  /** Changes for each save so a later edit uploads again. */
  uploadSession?: number;
  canUpload?: boolean;
  onUploaded?: (prescription: Prescription) => void;
}

const PRINT_CSS = `
@media print {
  @page { size: A5 portrait; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body * { visibility: hidden !important; }
  .prescription-print-root,
  .prescription-print-root * { visibility: visible !important; }
  body *:not(:has(.prescription-print-root)):not(.prescription-print-root):not(.prescription-print-root *) {
    display: none !important;
  }
  *:has(.prescription-print-root) {
    position: static !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    margin: 0 !important;
    padding: 0 !important;
    transform: none !important;
    filter: none !important;
    overflow: visible !important;
    contain: none !important;
  }
  .prescription-print-root {
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    margin: 0 !important;
    transform: scale(${PRINT_SCALE}) !important;
    transform-origin: top left !important;
    box-shadow: none !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
`;

export const PrescriptionViewModal: React.FC<PrescriptionViewModalProps> = ({
  prescription,
  patientName,
  onClose,
  autoUpload = false,
  uploadSession = 0,
  canUpload = true,
  onUploaded,
}) => {
  const { t, formatDate } = useLocale();
  const { toast } = useToast();
  const templateQuery = usePrescriptionTemplate();
  const sheetRef = useRef<HTMLDivElement>(null);
  const captureLock = useRef(false);
  const startedSession = useRef<number | null>(null);
  const letterheadAttempts = useRef(0);
  const templateUrlRef = useRef<string | null>(null);
  const refetchTemplateRef = useRef(templateQuery.refetch);
  templateUrlRef.current = templateQuery.data?.temporary_url ?? null;
  refetchTemplateRef.current = templateQuery.refetch;

  const [current, setCurrent] = useState<Prescription | null>(prescription);
  const [readyFor, setReadyFor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadWarning, setUploadWarning] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  useEffect(() => {
    setCurrent(prescription);
    setUploadWarning(null);
    setCaptureError(null);
    letterheadAttempts.current = 0;
  }, [prescription, uploadSession]);

  const shown = current && prescription && current.id === prescription.id ? current : prescription;
  const sheetReady = readyFor === uploadSession && !!shown;
  const template: PrescriptionTemplate | null = templateQuery.data ?? null;
  const templateUnavailable = templateQuery.isError && !templateQuery.data;

  const captureMessage = t(
    "prescriptions.captureError",
    "Could not capture the prescription image. If the letterhead did not appear, the storage bucket may be blocking the browser (CORS)."
  );
  const uploadMessage = t(
    "prescriptions.uploadWarning",
    "The prescription was saved, but the image could not be uploaded."
  );

  const uploadCurrent = useCallback(async () => {
    const element = sheetRef.current;
    if (!element || !shown || captureLock.current) return;
    captureLock.current = true;
    setBusy(true);
    setUploadWarning(null);
    setCaptureError(null);
    try {
      const updated = await captureAndUploadSheet(element, shown.id);
      setCurrent(updated);
      onUploaded?.(updated);
      toast.success(t("prescriptions.uploadSuccess", "Prescription image saved"));
    } catch (error) {
      if (error instanceof PrescriptionCaptureError) {
        setCaptureError(captureMessage);
      } else {
        setUploadWarning(uploadMessage);
      }
    } finally {
      captureLock.current = false;
      setBusy(false);
    }
  }, [captureMessage, onUploaded, shown, t, toast, uploadMessage]);

  useEffect(() => {
    if (!autoUpload || !canUpload || !sheetReady || !shown) return;
    if (startedSession.current === uploadSession) return;
    if (!sheetRef.current) return;

    // Development Strict Mode runs this effect twice. Wait a tick so the
    // simulated unmount can cancel the first attempt and only one image is posted.
    const timer = window.setTimeout(() => {
      if (startedSession.current === uploadSession) return;
      if (!sheetRef.current) return;
      startedSession.current = uploadSession;
      void uploadCurrent();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [autoUpload, canUpload, sheetReady, shown, uploadCurrent, uploadSession]);

  const handleReady = useCallback(() => {
    setReadyFor(uploadSession);
  }, [uploadSession]);

  const handleLetterheadError = useCallback(() => {
    letterheadAttempts.current += 1;
    if (letterheadAttempts.current > 1) {
      setCaptureError(captureMessage);
      return;
    }
    const before = templateUrlRef.current;
    void refetchTemplateRef.current().then((result) => {
      const after = result.data?.temporary_url ?? null;
      if (result.isError || !after || after === before) {
        setCaptureError(captureMessage);
      }
    });
  }, [captureMessage]);

  const handleDownload = async () => {
    const element = sheetRef.current;
    if (!element || !shown || captureLock.current) return;
    captureLock.current = true;
    setBusy(true);
    setCaptureError(null);
    try {
      const blob = await captureSheetToBlob(element);
      downloadBlob(blob, `prescription-${shown.id}.png`);
    } catch {
      setCaptureError(captureMessage);
    } finally {
      captureLock.current = false;
      setBusy(false);
    }
  };

  const dateLabel = shown?.created_at ? formatDate(shown.created_at) : "—";
  const needsImage = !shown?.temporary_url;
  const showRetry = Boolean(needsImage && canUpload && (!autoUpload || uploadWarning || captureError));

  return (
    <Modal isOpen={!!shown} onClose={onClose} className="max-w-[920px] p-5 sm:p-6">
      <style>{PRINT_CSS}</style>
      <div className="border-b border-gray-100 pb-4 mb-4 pe-12 dark:border-gray-800 print:hidden">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
          {t("prescriptions.viewTitle", "Prescription")}
        </h3>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-700"
          >
            {t("prescriptions.print", "Print")}
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={busy || templateQuery.isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-700"
          >
            {t("prescriptions.downloadPng", "Download PNG")}
          </button>
          {showRetry && (
            <button
              type="button"
              onClick={() => void uploadCurrent()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
            >
              {t("prescriptions.retryUpload", "Retry upload")}
            </button>
          )}
        </div>
      </div>

      {templateUnavailable && (
        <p className="mb-3 text-sm text-amber-800 dark:text-amber-300 print:hidden">
          {t("prescriptions.templateError", "The clinic letterhead could not be loaded. Showing a plain sheet.")}
        </p>
      )}
      {captureError && (
        <div
          role="alert"
          className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 print:hidden"
        >
          {captureError}
        </div>
      )}
      {uploadWarning && (
        <div
          role="alert"
          className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 print:hidden"
        >
          {uploadWarning}
        </div>
      )}

      <div className="max-h-[70vh] overflow-auto">
        {templateQuery.isPending ? (
          <div className="flex min-h-40 items-center justify-center">
            <ToothSpinner size={32} />
          </div>
        ) : (
          shown && (
            <PrescriptionSheet
              key={`${shown.id}-${uploadSession}`}
              ref={sheetRef}
              prescription={shown}
              template={template}
              patientName={patientName}
              doctorName={shown.doctor_name}
              dateLabel={dateLabel}
              dateIso={shown?.created_at ?? null}
              title={t("prescriptions.viewTitle", "Prescription")}
              notesLabel={t("prescriptions.notes", "Notes")}
              onReady={handleReady}
              onLetterheadError={handleLetterheadError}
            />
          )
        )}
      </div>
    </Modal>
  );
};
