"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AutoGrowTextarea } from "@/components/common/AutoGrowTextarea";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { SearchableCombobox } from "@/components/common/SearchableCombobox";
import { toothNotesApi } from "@/features/odontogram/api/toothNotesApi";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";
import { patientTreatmentsApi, treatmentTemplatesApi } from "@/features/treatments/api/treatmentsApi";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { activeDuplicateToothNumbers } from "@/features/treatments/utils/duplicateToothTreatment";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { serviceCatalogListParams } from "@/features/treatments/utils/serviceCatalogQuery";
import { useCan, useLocale, usePermissions, useRole } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { requiresAppointmentToAddTreatment } from "@/lib/treatmentUiRbac";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import type { PatientTreatment, TreatmentTemplate } from "@/types";

interface PickedService {
  service: TreatmentTemplate;
  actualPrice: string;
  /** Optional note per tooth number. */
  notes: Record<string, string>;
}

export interface CreatedToothRow {
  toothNumber: string;
  toothRowId: string;
}

function createdToothRows(created: PatientTreatment): CreatedToothRow[] {
  return (created.teeth ?? [])
    .filter((tooth) => Boolean(tooth.id))
    .map((tooth) => ({ toothNumber: String(tooth.tooth_number), toothRowId: tooth.id as string }));
}

function isToothScopedService(service: TreatmentTemplate): boolean {
  return (service.scope ?? "tooth") === "tooth";
}

const ACTUAL_PRICE_STEP = 50;

function ActualPriceInput({
  value,
  disabled,
  ariaLabel,
  onValue,
}: {
  value: string;
  disabled: boolean;
  ariaLabel: string;
  onValue: (next: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const onValueRef = useRef(onValue);
  onValueRef.current = onValue;

  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? ACTUAL_PRICE_STEP : -ACTUAL_PRICE_STEP;
      const next = Math.max(0, parseWholeUnitAmount(node.value) + delta);
      onValueRef.current(String(next));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <input
      ref={inputRef}
      {...wholeUnitMoneyInputProps}
      dir="ltr"
      step={ACTUAL_PRICE_STEP}
      disabled={disabled}
      value={value}
      aria-label={ariaLabel}
      onChange={(event) => onValue(event.target.value.replace(/[^\d]/g, ""))}
      className="h-9 w-28 rounded-lg border border-gray-200 bg-white px-2 text-end font-mono text-sm tabular-nums text-gray-900 focus:border-brand-400 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
    />
  );
}

export interface ClinicalServiceQuickPickProps {
  patientId: string;
  toothNumbers: string[];
  appointmentId?: string | null;
  patientTreatments?: PatientTreatment[];
  onCreated?: () => void | Promise<void>;
  /** Called with the tooth rows of every treatment created, even if a later one in the batch fails. */
  onRowsCreated?: (rows: CreatedToothRow[]) => void;
  /** Collect several services, then create them together for the same tooth. */
  multiple?: boolean;
  /** Optional note under each selected service. Used by the record-treatment card. */
  allowToothNotes?: boolean;
}

export const ClinicalServiceQuickPick: React.FC<ClinicalServiceQuickPickProps> = ({
  patientId,
  toothNumbers,
  appointmentId,
  patientTreatments = [],
  onCreated,
  onRowsCreated,
  multiple = false,
  allowToothNotes = false,
}) => {
  const { t, locale, formatCurrency } = useLocale();
  const { role } = useRole();
  const { canChangePrice: canEditPrice } = usePermissions();
  const canCreateToothNote = useCan("toothRecord:create");
  const showNoteField = allowToothNotes && canCreateToothNote;
  const queryClient = useQueryClient();
  const createInFlightRef = useRef(false);
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<PickedService[]>([]);
  const [duplicateConfirm, setDuplicateConfirm] = useState<{
    serviceId: string;
    label: string;
    teeth: string[];
    /** Service is already in the list; confirming should create the batch. */
    pendingCreate?: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noteWarning, setNoteWarning] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const needsAppointment = requiresAppointmentToAddTreatment(role);
  const blocked = needsAppointment && !appointmentId;

  const listQuery = useQuery({
    queryKey: queryKeys.services.list("clinical", "tooth-quick"),
    queryFn: async () =>
      (await treatmentTemplatesApi.listActive(serviceCatalogListParams("clinical"))).filter(
        (item) => item.category !== "visit" && isToothScopedService(item)
      ),
  });

  const services = listQuery.data ?? [];
  const toothKey = toothNumbers.join(",");

  // Keep already chosen services when the tooth set grows or shrinks.
  // Only the duplicate prompt is tied to the current teeth.
  useEffect(() => {
    setDuplicateConfirm(null);
  }, [toothKey]);

  const hint = useMemo(() => {
    if (blocked) {
      return t(
        "odontogram.addTreatmentNeedsAppointment",
        "Open this from an appointment to add a treatment"
      );
    }
    return null;
  }, [blocked, t]);

  const serviceLabel = (service: TreatmentTemplate) =>
    `${pickLocalizedTreatmentName(service, locale)} (${formatCurrency(service.default_price)})`;

  const conflictingTeeth = (serviceId: string) =>
    activeDuplicateToothNumbers(serviceId, toothNumbers, patientTreatments);

  const duplicateMessage = (label: string, teeth: string[]) => {
    if (teeth.length <= 1) {
      return t(
        "odontogram.duplicateTreatmentWarning",
        "This tooth already has an active {service} treatment. Add another anyway?"
      ).replace("{service}", label);
    }
    const list = teeth.map((number) => formatChartToothLabel(number, locale)).join(", ");
    return t(
      "odontogram.duplicateTreatmentWarningMany",
      "These teeth already have an active {service} treatment: {teeth}. Add another anyway?"
    )
      .replace("{service}", label)
      .replace("{teeth}", list);
  };

  const createForService = async (serviceId: string, skipDuplicateCheck = false) => {
    if (blocked || creating || createInFlightRef.current) return;

    const service = services.find((s) => s.id === serviceId);
    const label = service ? pickLocalizedTreatmentName(service, locale) : serviceId;

    if (!skipDuplicateCheck) {
      const teeth = conflictingTeeth(serviceId);
      if (teeth.length > 0) {
        setDuplicateConfirm({ serviceId, label, teeth });
        setError(null);
        return;
      }
    }

    setDuplicateConfirm(null);
    setError(null);
    setFieldErrors({});
    createInFlightRef.current = true;
    setCreating(true);
    try {
      const created = await patientTreatmentsApi.createPatientTreatment(patientId, {
        service_id: serviceId,
        tooth_numbers: toothNumbers.length > 0 ? toothNumbers : undefined,
        appointment_id: appointmentId || undefined,
      });
      await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId: created.id });
      onRowsCreated?.(createdToothRows(created));
      await onCreated?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setError(t("patientProfile.createFailed", "Failed to create treatment"));
      }
    } finally {
      createInFlightRef.current = false;
      setCreating(false);
    }
  };

  const addPicked = (serviceId: string, skipDuplicateCheck = false) => {
    const service = services.find((item) => item.id === serviceId);
    if (!service || picked.some((item) => item.service.id === service.id)) return;
    const label = pickLocalizedTreatmentName(service, locale);
    if (!skipDuplicateCheck) {
      const teeth = conflictingTeeth(serviceId);
      if (teeth.length > 0) {
        setDuplicateConfirm({ serviceId, label, teeth });
        setError(null);
        return;
      }
    }
    setDuplicateConfirm(null);
    setPicked((current) =>
      current.some((item) => item.service.id === service.id)
        ? current
        : [
            ...current,
            {
              service,
              actualPrice: String(toWholeUnitAmount(Number(service.default_price))),
              notes: {},
            },
          ]
    );
  };

  const noteNotSavedWarning = (services: string[]) =>
    t(
      "odontogram.serviceNoteNotSaved",
      "{service} was added, but the note was not saved. You can add it from the procedure card."
    ).replace("{service}", services.join(", "));

  const refreshCreated = async (treatmentId: string) => {
    await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId });
    await queryClient.invalidateQueries({ queryKey: queryKeys.patients.toothNotes(patientId) });
  };

  const createSelected = async (skipDuplicateCheck = false) => {
    if (blocked || creating || createInFlightRef.current || picked.length === 0) return;

    if (!skipDuplicateCheck) {
      const conflicts = picked
        .map((item) => ({
          serviceId: item.service.id,
          label: pickLocalizedTreatmentName(item.service, locale),
          teeth: conflictingTeeth(item.service.id),
        }))
        .filter((item) => item.teeth.length > 0);
      if (conflicts.length > 0) {
        setDuplicateConfirm({
          serviceId: conflicts[0].serviceId,
          label: conflicts.map((item) => item.label).join(", "),
          teeth: [...new Set(conflicts.flatMap((item) => item.teeth))],
          pendingCreate: true,
        });
        setError(null);
        return;
      }
    }

    setDuplicateConfirm(null);
    setError(null);
    setNoteWarning(null);
    setFieldErrors({});
    createInFlightRef.current = true;
    setCreating(true);
    const pending = [...picked];
    let createdId: string | null = null;
    const createdRows: CreatedToothRow[] = [];
    const noteFailures: string[] = [];
    try {
      for (const item of picked) {
        const created = await patientTreatmentsApi.createPatientTreatment(patientId, {
          service_id: item.service.id,
          tooth_numbers: toothNumbers.length > 0 ? toothNumbers : undefined,
          appointment_id: appointmentId || undefined,
          agreed_price: parseWholeUnitAmount(item.actualPrice),
        });
        createdId = created.id;
        pending.shift();
        const rows = createdToothRows(created);
        createdRows.push(...rows);

        if (allowToothNotes) {
          let noteFailed = false;
          for (const number of toothNumbers) {
            const noteText = (item.notes[number] ?? "").trim();
            if (!noteText) continue;
            const row = rows.find((candidate) => candidate.toothNumber === String(number));
            if (!row) {
              noteFailed = true;
              continue;
            }
            try {
              await toothNotesApi.create(patientId, {
                patient_treatment_tooth_id: row.toothRowId,
                body: noteText,
              });
            } catch {
              noteFailed = true;
            }
          }
          if (noteFailed) noteFailures.push(pickLocalizedTreatmentName(item.service, locale));
        }
      }
      if (createdId) {
        await refreshCreated(createdId);
      }
      onRowsCreated?.(createdRows);
      setPicked([]);
      if (noteFailures.length > 0) {
        setNoteWarning(noteNotSavedWarning(noteFailures));
      }
      await onCreated?.();
    } catch (err) {
      setPicked(pending);
      if (noteFailures.length > 0) {
        setNoteWarning(noteNotSavedWarning(noteFailures));
      }
      if (createdId) {
        await refreshCreated(createdId);
      }
      if (createdRows.length > 0) {
        onRowsCreated?.(createdRows);
      }
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setError(t("patientProfile.createFailed", "Failed to create treatment"));
      }
    } finally {
      createInFlightRef.current = false;
      setCreating(false);
    }
  };

  const setToothNote = (serviceId: string, toothNumber: string, value: string) =>
    setPicked((current) =>
      current.map((row) =>
        row.service.id === serviceId ? { ...row, notes: { ...row.notes, [toothNumber]: value } } : row
      )
    );

  const handlePick = (serviceId: string) => {
    if (!serviceId || blocked || creating || createInFlightRef.current) return;
    if (multiple) {
      addPicked(serviceId);
      return;
    }
    void createForService(serviceId);
  };

  return (
    <div className="space-y-2" data-testid="clinical-service-quick-pick">
      <h5 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {t("odontogram.addTreatment", "Add treatment")}
      </h5>
      {hint && <p className="text-xs text-amber-700 dark:text-amber-300">{hint}</p>}
      {duplicateConfirm && (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
          data-testid="duplicate-treatment-warning"
        >
          <p>{duplicateMessage(duplicateConfirm.label, duplicateConfirm.teeth)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={() => {
                if (duplicateConfirm.pendingCreate) {
                  void createSelected(true);
                  return;
                }
                if (multiple) addPicked(duplicateConfirm.serviceId, true);
                else void createForService(duplicateConfirm.serviceId, true);
              }}
              className="rounded bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              {t("odontogram.addDuplicateAnyway", "Add anyway")}
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={() => setDuplicateConfirm(null)}
              className="rounded border border-amber-300 px-2 py-1 text-[11px] font-medium dark:border-amber-800"
            >
              {t("common.cancel", "Cancel")}
            </button>
          </div>
        </div>
      )}
      <SearchableCombobox<TreatmentTemplate>
        value=""
        onChange={(id) => handlePick(id)}
        options={services}
        getOptionValue={(service) => service.id}
        getOptionLabel={serviceLabel}
        getOptionSearchText={(service) => `${service.name_ar} ${service.name_en || ""}`}
        isLoading={listQuery.isLoading}
        disabled={blocked || creating}
        clearable={false}
        resetQueryOnSelect
        ariaLabel={t("services.selectService", "Select a service")}
        placeholder={
          creating
            ? t("common.saving", "Saving...")
            : t("odontogram.pickServiceToAdd", "Choose a service to add…")
        }
        emptyMessage={t("services.noServicesFound", "No services found")}
        emptySearchHint={t("common.tryDifferentSearch", "Try a different search term")}
      />
      {multiple && picked.length > 0 && (
        <ul className="space-y-2" data-testid="selected-services">
          {picked.map((item) => {
            const name = pickLocalizedTreatmentName(item.service, locale);
            return (
              <li
                key={item.service.id}
                className="space-y-2 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900/40"
              >
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{name}</p>
                    <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                      {t("odontogram.defaultServicePrice", "Default")}{" "}
                      <span className="font-mono tabular-nums">
                        {formatCurrency(Number(item.service.default_price))}
                      </span>
                      {toothNumbers.length > 1 && (
                        <span>
                          {" · "}
                          {t("odontogram.pricePerTooth", "Per tooth · {count} teeth").replace(
                            "{count}",
                            String(toothNumbers.length)
                          )}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      {t("odontogram.actualServicePrice", "Actual price")}
                    </span>
                    {canEditPrice ? (
                      <ActualPriceInput
                        value={item.actualPrice}
                        disabled={creating}
                        ariaLabel={`${t("odontogram.actualServicePrice", "Actual price")} ${name}`}
                        onValue={(next) =>
                          setPicked((current) =>
                            current.map((row) =>
                              row.service.id === item.service.id ? { ...row, actualPrice: next } : row
                            )
                          )
                        }
                      />
                    ) : (
                      <span className="font-mono text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                        {formatCurrency(parseWholeUnitAmount(item.actualPrice))}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() =>
                      setPicked((current) => current.filter((row) => row.service.id !== item.service.id))
                    }
                    className="shrink-0 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    aria-label={t("common.remove", "Remove")}
                  >
                    ×
                  </button>
                </div>
                {showNoteField &&
                  (toothNumbers.length === 1 ? (
                    <AutoGrowTextarea
                      minRows={2}
                      value={item.notes[toothNumbers[0]] ?? ""}
                      maxLength={2000}
                      disabled={creating}
                      onChange={(event) => setToothNote(item.service.id, toothNumbers[0], event.target.value)}
                      placeholder={t("odontogram.notesPlaceholder", "Write a note about this tooth...")}
                      aria-label={`${t("odontogram.optionalServiceNote", "Note (optional)")} ${name}`}
                      className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                    />
                  ) : (
                    toothNumbers.length > 1 && (
                      <div className="space-y-1.5" data-testid="per-tooth-notes">
                        <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                          {t("odontogram.perToothNotes", "Note for each tooth (optional)")}
                        </p>
                        {toothNumbers.map((number) => {
                          const toothLabel = formatChartToothLabel(number, locale);
                          return (
                            <div key={number} className="flex items-start gap-2">
                              <span
                                dir="ltr"
                                className="mt-1.5 w-14 shrink-0 font-mono text-[11px] font-semibold text-gray-600 dark:text-gray-300"
                              >
                                {toothLabel}
                              </span>
                              <AutoGrowTextarea
                                minRows={1}
                                value={item.notes[number] ?? ""}
                                maxLength={2000}
                                disabled={creating}
                                onChange={(event) => setToothNote(item.service.id, number, event.target.value)}
                                placeholder={t("odontogram.notesPlaceholder", "Write a note about this tooth...")}
                                aria-label={`${t("odontogram.optionalServiceNote", "Note (optional)")} ${name} ${toothLabel}`}
                                className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      {multiple && (
        <button
          type="button"
          disabled={blocked || creating || picked.length === 0}
          onClick={() => void createSelected()}
          className="inline-flex w-full items-center justify-center rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
        >
          {creating
            ? t("common.saving", "Saving...")
            : toothNumbers.length > 1
              ? t(
                  "odontogram.addSelectedServicesToTeeth",
                  "Add selected services to {count} teeth"
                ).replace("{count}", String(toothNumbers.length))
              : t("odontogram.addSelectedServices", "Add selected services")}
        </button>
      )}
      {noteWarning && (
        <p className="text-xs text-amber-700 dark:text-amber-300" role="status">
          {noteWarning}
        </p>
      )}
      <FormErrorAlert message={error} errors={fieldErrors} />
    </div>
  );
};
