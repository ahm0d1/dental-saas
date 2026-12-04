"use client";

import { CSSProperties, FormEvent, useEffect, useRef, useState } from "react";
import { PrescriptionSheet } from "@/features/prescriptions/components/PrescriptionSheet";
import {
  SHEET_WIDTH_PX,
  layoutToStyle,
  plainSheetHeightPx,
  slotToStyle,
} from "@/features/prescriptions/utils/prescriptionSheetLayout";
import { useLocale, useToast } from "@/hooks";
import type { Prescription } from "@/types";
import { platformApi, PlatformApiError } from "./api";
import {
  DEFAULT_DATE_SLOT,
  DEFAULT_NAME_SLOT,
  buildTemplateFormData,
  formFromLayout,
  layoutFromForm,
  validateTemplateForm,
  type TemplateForm,
  type TemplateSlotForm,
} from "./prescriptionTemplate";
import { Field, LoadingBlock, Panel } from "./ui";
import Button from "@/components/ui/button/Button";
import Checkbox from "@/components/form/input/Checkbox";

const PREVIEW_WIDTH = 360;
const MAX_LETTERHEAD_BYTES = 5 * 1024 * 1024;
const SLOT_GUIDE_HEIGHT = "6%";

const SAMPLE_PRESCRIPTION: Prescription = {
  id: "sample",
  patient_id: "sample-patient",
  doctor_id: "sample-doctor",
  doctor_name: "Dr. Sara Hassan",
  appointment_id: null,
  notes: null,
  items: [
    {
      id: "sample-1",
      medicine_id: null,
      name: "أموكسيسيلين",
      dose: "500 mg",
      frequency: "3 times daily",
      duration: "5 days",
      instructions: null,
      sort_order: 0,
    },
    {
      id: "sample-2",
      medicine_id: null,
      name: "Ibuprofen",
      dose: "400 mg",
      frequency: "twice daily",
      duration: "3 days",
      instructions: null,
      sort_order: 1,
    },
    {
      id: "sample-3",
      medicine_id: null,
      name: "Chlorhexidine rinse",
      dose: null,
      frequency: null,
      duration: null,
      instructions: "Rinse with 10 ml for 30 seconds twice daily after brushing, and do not swallow.",
      sort_order: 2,
    },
  ],
};

function templateError(code: string | undefined, t: (path: string, fallback?: string) => string): string | undefined {
  if (code === "range") return t("platformAdmin.templateRange", "Must be between 0 and 100.");
  if (code === "inside") return t("platformAdmin.templateInside", "The layout must stay inside the letterhead.");
  return code;
}

export function PrescriptionTemplatePanel({ clinicId }: { clinicId: string }) {
  const { t } = useLocale();
  const { toast } = useToast();
  const [form, setForm] = useState<TemplateForm>(() => formFromLayout(null));
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showGuides, setShowGuides] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    platformApi
      .prescriptionTemplate(clinicId)
      .then((template) => {
        if (cancelled) return;
        setSavedUrl(template.temporary_url);
        setForm(formFromLayout(template.layout));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        toast.error(err instanceof PlatformApiError ? err.message : t("platformAdmin.templateLoadFailed", "Unable to load the prescription template."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clinicId, t, toast]);

  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const clientErrors = validateTemplateForm(form);
  const needsLetterhead = !file && !savedUrl;
  const previewUrl = objectUrl ?? savedUrl;

  const messageFor = (key: string): string | undefined => templateError(clientErrors[key], t) ?? serverErrors[key]?.[0];

  const clearServer = () => setServerErrors({});

  const setContent = (key: "top" | "left" | "width" | "height", value: number) => {
    clearServer();
    setForm((current) => ({ ...current, [key]: value }));
  };

  const setSlot = (slot: "name" | "date", key: keyof TemplateSlotForm, value: number) => {
    clearServer();
    setForm((current) => ({ ...current, [slot]: { ...current[slot], [key]: value } }));
  };

  const setSlotEnabled = (slot: "name" | "date", enabled: boolean) => {
    clearServer();
    const defaults = slot === "name" ? DEFAULT_NAME_SLOT : DEFAULT_DATE_SLOT;
    setForm((current) => ({
      ...current,
      [slot]: enabled ? { enabled: true, ...defaults } : { ...current[slot], enabled: false },
    }));
  };

  const onFile = (next: File | null) => {
    if (!next) return;
    if (next.type !== "image/png" && next.type !== "image/jpeg") {
      toast.error(t("platformAdmin.templateLetterheadType", "Letterhead must be a PNG or JPEG image."));
      setFileInputKey((current) => current + 1);
      return;
    }
    if (next.size > MAX_LETTERHEAD_BYTES) {
      toast.error(t("platformAdmin.templateLetterheadSize", "Letterhead must be 5 MB or smaller."));
      setFileInputKey((current) => current + 1);
      return;
    }
    clearServer();
    setFile(next);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (Object.keys(clientErrors).length > 0 || needsLetterhead) return;
    setBusy(true);
    clearServer();
    try {
      const saved = await platformApi.updatePrescriptionTemplate(clinicId, buildTemplateFormData(form, file));
      setSavedUrl(saved.temporary_url);
      setForm(formFromLayout(saved.layout));
      setFile(null);
      setFileInputKey((current) => current + 1);
      toast.success(t("platformAdmin.templateSaved", "Prescription template saved."));
    } catch (err: unknown) {
      if (err instanceof PlatformApiError && err.status === 422 && err.errors && Object.keys(err.errors).length > 0) {
        setServerErrors(err.errors);
      } else {
        toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.templateSaveFailed", "Could not save the prescription template."));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={t("platformAdmin.templateTitle", "Prescription template")}>
      {loading ? (
        <LoadingBlock />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <form onSubmit={(event) => void save(event)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
                {t("platformAdmin.templateLetterhead", "Letterhead")}
                <Field
                  key={fileInputKey}
                  type="file"
                  accept="image/png,image/jpeg"
                  aria-label={t("platformAdmin.templateLetterhead", "Letterhead")}
                  className="mt-1 w-full"
                  onChange={(event) => onFile(event.target.files?.[0] ?? null)}
                />
              </label>
              {needsLetterhead && <p className="mt-1 text-xs text-gray-500">{t("platformAdmin.templateLetterheadRequired", "A letterhead image is required.")}</p>}
              {messageFor("letterhead") && <p className="mt-1 text-xs text-error-600">{messageFor("letterhead")}</p>}
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-gray-800 dark:text-white/90">{t("platformAdmin.templateContentBox", "Content box")}</legend>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <PercentField label={t("platformAdmin.templateTop", "Top")} value={form.top} error={messageFor("layout.top")} onChange={(value) => setContent("top", value)} />
                <PercentField label={t("platformAdmin.templateLeft", "Left")} value={form.left} error={messageFor("layout.left")} onChange={(value) => setContent("left", value)} />
                <PercentField label={t("platformAdmin.templateWidth", "Width")} value={form.width} error={messageFor("layout.width")} onChange={(value) => setContent("width", value)} />
                <PercentField label={t("platformAdmin.templateHeight", "Height")} value={form.height} error={messageFor("layout.height")} onChange={(value) => setContent("height", value)} />
              </div>
            </fieldset>
            <SlotFields
              label={t("platformAdmin.templateName", "Name")}
              topLabel={t("platformAdmin.templateTop", "Top")}
              leftLabel={t("platformAdmin.templateLeft", "Left")}
              widthLabel={t("platformAdmin.templateWidth", "Width")}
              slot={form.name}
              prefix="layout.name"
              messageFor={messageFor}
              onEnabled={(enabled) => setSlotEnabled("name", enabled)}
              onChange={(key, value) => setSlot("name", key, value)}
            />
            <SlotFields
              label={t("platformAdmin.templateDate", "Date")}
              topLabel={t("platformAdmin.templateTop", "Top")}
              leftLabel={t("platformAdmin.templateLeft", "Left")}
              widthLabel={t("platformAdmin.templateWidth", "Width")}
              slot={form.date}
              prefix="layout.date"
              messageFor={messageFor}
              onEnabled={(enabled) => setSlotEnabled("date", enabled)}
              onChange={(key, value) => setSlot("date", key, value)}
            />
            <Button size="sm" disabled={busy || needsLetterhead || Object.keys(clientErrors).length > 0}>
              {busy ? t("platformAdmin.templateSaving", "Saving...") : t("platformAdmin.templateSave", "Save template")}
            </Button>
          </form>
          <div>
            <label className="mb-2 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <Checkbox checked={showGuides} onChange={setShowGuides} />
              {t("platformAdmin.templateShowGuides", "Show guides")}
            </label>
            <SheetPreview form={form} previewUrl={previewUrl} showGuides={showGuides} />
          </div>
        </div>
      )}
    </Panel>
  );
}

function PercentField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: number;
  error?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
      {label}
      <Field
        type="number"
        step={0.5}
        min={0}
        max={100}
        value={Number.isFinite(value) ? value : ""}
        aria-label={label}
        className="mt-1 w-full"
        onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))}
      />
      {error ? <span className="mt-1 block font-normal text-error-600 dark:text-error-400">{error}</span> : null}
    </label>
  );
}

function SlotFields({
  label,
  topLabel,
  leftLabel,
  widthLabel,
  slot,
  prefix,
  messageFor,
  onEnabled,
  onChange,
}: {
  label: string;
  topLabel: string;
  leftLabel: string;
  widthLabel: string;
  slot: TemplateSlotForm;
  prefix: string;
  messageFor: (key: string) => string | undefined;
  onEnabled: (enabled: boolean) => void;
  onChange: (key: "top" | "left" | "width", value: number) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-gray-800 dark:text-white/90">
        <label className="inline-flex items-center gap-2">
          <Checkbox checked={slot.enabled} onChange={onEnabled} />
          {label}
        </label>
      </legend>
      {slot.enabled && (
        <div className="grid grid-cols-3 gap-3">
          <PercentField label={topLabel} value={slot.top} error={messageFor(`${prefix}.top`)} onChange={(value) => onChange("top", value)} />
          <PercentField label={leftLabel} value={slot.left} error={messageFor(`${prefix}.left`)} onChange={(value) => onChange("left", value)} />
          <PercentField label={widthLabel} value={slot.width} error={messageFor(`${prefix}.width`)} onChange={(value) => onChange("width", value)} />
        </div>
      )}
    </fieldset>
  );
}

function SheetPreview({ form, previewUrl, showGuides }: { form: TemplateForm; previewUrl: string | null; showGuides: boolean }) {
  const { t, formatDate } = useLocale();
  const sheetRef = useRef<HTMLDivElement>(null);
  const [sheetHeight, setSheetHeight] = useState(plainSheetHeightPx());
  const dateIso = new Date().toISOString();
  const layout = layoutFromForm(form);
  const scale = PREVIEW_WIDTH / SHEET_WIDTH_PX;

  useEffect(() => {
    const node = sheetRef.current;
    if (!node) return;
    const measure = () => {
      const next = node.offsetHeight;
      if (next > 0) setSheetHeight(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      data-preview-frame=""
      dir="ltr"
      className="relative rounded-lg border border-gray-200 bg-white"
      style={{ width: PREVIEW_WIDTH, height: sheetHeight * scale }}
    >
      <div
        ref={sheetRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: SHEET_WIDTH_PX,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        <PrescriptionSheet
          prescription={SAMPLE_PRESCRIPTION}
          template={{ temporary_url: previewUrl, layout }}
          patientName="محمد أحمد"
          doctorName="Dr. Sara Hassan"
          dateIso={dateIso}
          dateLabel={formatDate(dateIso)}
          title={t("prescriptions.viewTitle", "Prescription")}
          notesLabel={t("prescriptions.notes", "Notes")}
        />
        {showGuides && (
          <div aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 2 }}>
            <GuideBox label={t("platformAdmin.templateGuideContent", "Content")} color="#2563eb" fill="rgba(37, 99, 235, 0.16)" style={layoutToStyle(layout)} />
            {form.name.enabled && (
              <GuideBox
                label={t("platformAdmin.templateGuideName", "Name")}
                color="#16a34a"
                fill="rgba(22, 163, 74, 0.18)"
                style={{ ...slotToStyle(form.name), height: SLOT_GUIDE_HEIGHT }}
              />
            )}
            {form.date.enabled && (
              <GuideBox
                label={t("platformAdmin.templateGuideDate", "Date")}
                color="#ea580c"
                fill="rgba(234, 88, 12, 0.18)"
                style={{ ...slotToStyle(form.date), height: SLOT_GUIDE_HEIGHT }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function GuideBox({
  label,
  color,
  fill,
  style,
}: {
  label: string;
  color: string;
  fill: string;
  style: CSSProperties;
}) {
  return (
    <div style={{ ...style, boxSizing: "border-box", border: `2px solid ${color}`, backgroundColor: fill }}>
      <span style={{ display: "block", padding: "2px 4px", fontSize: 22, lineHeight: 1.1, color }}>{label}</span>
    </div>
  );
}
