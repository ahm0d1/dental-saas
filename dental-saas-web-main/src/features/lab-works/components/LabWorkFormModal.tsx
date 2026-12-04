"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { PatientSelect } from "@/features/appointments/components/PatientSelect";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";
import { useCan, useLocale, useToast } from "@/hooks";
import { CloseIcon, PlusIcon } from "@/icons";
import { ApiError } from "@/lib/api";
import { Lab, LabWork, LabWorkType } from "@/types";
import { labsApi } from "../api/labsApi";
import { labWorksApi } from "../api/labWorksApi";
import { labWorkTypesApi } from "../api/labWorkTypesApi";
import { LabFormModal } from "./LabFormModal";
import { LabWorkTypeFormModal, workNameKey } from "./LabWorkTypeFormModal";
import { LAB_WORK_SUGGESTIONS } from "../constants";
import { addCalendarDays, clinicTodayDateString } from "../utils/labWorkDates";
import { DateInput } from "@/components/form/DateInput";
import { SelectMenu } from "@/components/form/SelectMenu";

const inputClass =
  "w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

interface LabWorkFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  work?: LabWork | null;
  lockedPatientId?: string;
  lockedPatientName?: string;
  onLabCreated?: () => void;
  onSuccess: () => void;
}

export const LabWorkFormModal: React.FC<LabWorkFormModalProps> = ({
  isOpen,
  onClose,
  work,
  lockedPatientId,
  lockedPatientName,
  onLabCreated,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();
  const canCreateLab = useCan("lab:create");
  const canCreateWork = useCan("labWork:create");
  const { timezone } = useClinicHours();
  const today = clinicTodayDateString(timezone);

  const [labs, setLabs] = useState<Lab[]>([]);
  const [patientId, setPatientId] = useState("");
  const [labId, setLabId] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [sentOn, setSentOn] = useState(today);
  const [expectedOn, setExpectedOn] = useState(today);
  const [receivedOn, setReceivedOn] = useState("");
  const [expectedTouched, setExpectedTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [workTypes, setWorkTypes] = useState<LabWorkType[]>([]);
  const [removingWorkTypeId, setRemovingWorkTypeId] = useState<string | null>(null);
  const [isLabFormOpen, setIsLabFormOpen] = useState(false);
  const [isWorkTypeFormOpen, setIsWorkTypeFormOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsLabFormOpen(false);
      setIsWorkTypeFormOpen(false);
      return;
    }
    labsApi.getLabs({ status: "active", per_page: 100 }).then((res) => setLabs(res.items)).catch(() => setLabs([]));
    labWorkTypesApi.getLabWorkTypes().then(setWorkTypes).catch(() => setWorkTypes([]));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (work) {
      setPatientId(work.patient_id);
      setLabId(work.lab_id);
      setDescription(work.description);
      setNotes(work.notes ?? "");
      setSentOn(work.sent_on);
      setExpectedOn(work.expected_on);
      setReceivedOn(work.received_on ?? "");
      setExpectedTouched(true);
    } else {
      setPatientId(lockedPatientId ?? "");
      setLabId("");
      setDescription("");
      setNotes("");
      setSentOn(today);
      setExpectedOn(today);
      setReceivedOn("");
      setExpectedTouched(false);
    }
    setGeneralError(null);
    setFieldErrors({});
  }, [isOpen, work, lockedPatientId, today]);

  const labOptions = useMemo(() => {
    if (work?.lab && !labs.some((lab) => lab.id === work.lab?.id)) {
      return [
        {
          id: work.lab.id,
          name: work.lab.name,
          phone: "",
          contact_person: null,
          address: null,
          default_turnaround_days: null,
          notes: null,
          is_active: work.lab.is_active,
        } satisfies Lab,
        ...labs,
      ];
    }
    return labs;
  }, [labs, work]);

  const applyExpected = (nextSent: string, nextLabId: string, touched: boolean) => {
    if (touched) return;
    const lab = labOptions.find((item) => item.id === nextLabId);
    const days = lab?.default_turnaround_days ?? null;
    setExpectedOn(days === null ? nextSent : addCalendarDays(nextSent, days));
  };

  const suggestionLabels = LAB_WORK_SUGGESTIONS.map((item) => t(`labWorks.suggestionsList.${item.key}`, item.fallback));

  const removeWorkType = async (type: LabWorkType) => {
    setRemovingWorkTypeId(type.id);
    try {
      await labWorkTypesApi.deleteLabWorkType(type.id);
      setWorkTypes((current) => current.filter((item) => item.id !== type.id));
      toast.success(t("labWorks.removeWorkSuccess", "Work removed from the list."));
    } catch {
      toast.error(t("labWorks.workTypeRemoveError", "Could not remove the work name."));
    } finally {
      setRemovingWorkTypeId(null);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    if (expectedOn < sentOn) {
      setFieldErrors({ expected_on: [t("labWorks.expectedBeforeSent", "The expected date must be on or after the date sent.")] });
      return;
    }

    setIsSubmitting(true);
    try {
      if (work) {
        await labWorksApi.updateLabWork(work.id, {
          lab_id: labId,
          description: description.trim(),
          notes: notes.trim() || null,
          sent_on: sentOn,
          expected_on: expectedOn,
          ...(work.status === "received" ? { received_on: receivedOn } : {}),
        });
        toast.success(t("labWorks.updateSuccess", "Lab work updated."));
      } else {
        await labWorksApi.createLabWork({
          patient_id: patientId,
          lab_id: labId,
          description: description.trim(),
          notes: notes.trim() || null,
          sent_on: sentOn,
          expected_on: expectedOn,
        });
        toast.success(t("labWorks.createSuccess", "Lab work recorded."));
      }
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setGeneralError(t("labWorks.saveError", "Could not save the lab work."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={work ? t("labWorks.edit", "Edit lab work") : t("labWorks.add", "Send to lab")}
      className="max-w-lg p-6"
    >
      <FormErrorAlert
        message={generalError}
        errors={fieldErrors}
        fieldLabels={{
          patient_id: t("labWorks.patient", "Patient"),
          lab_id: t("labWorks.lab", "Lab"),
          description: t("labWorks.description", "Work"),
          notes: t("labWorks.notes", "Notes"),
          sent_on: t("labWorks.sentOn", "Date sent"),
          expected_on: t("labWorks.expectedOn", "Expected back"),
          received_on: t("labWorks.receivedOn", "Received"),
          status: t("labWorks.status", "Status"),
        }}
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label={t("labWorks.patient", "Patient")} required error={fieldErrors.patient_id}>
          <PatientSelect
            value={patientId}
            onChange={setPatientId}
            disabled={Boolean(work || lockedPatientId)}
            required
            initialPatientName={work?.patient?.full_name || lockedPatientName}
          />
        </FormField>
        <FormField label={t("labWorks.lab", "Lab")} required error={fieldErrors.lab_id}>
          <div className="flex items-center gap-2">
            <SelectMenu
              required
              aria-label={t("labWorks.lab", "Lab")}
              value={labId}
              onChange={(next) => {
                setLabId(next);
                applyExpected(sentOn, next, expectedTouched);
              }}
              options={[
                { value: "", label: t("labWorks.lab", "Lab") },
                ...labOptions.map((lab) => ({
                  value: lab.id,
                  label: `${lab.name}${lab.is_active ? "" : ` (${t("labs.deactivated", "Inactive")})`}`,
                })),
              ]}
            />
            {canCreateLab && (
              <button
                type="button"
                onClick={() => setIsLabFormOpen(true)}
                aria-label={t("labs.add", "Add lab")}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-brand-600 hover:bg-brand-50 dark:border-gray-800 dark:text-brand-400 dark:hover:bg-brand-950/40"
              >
                <PlusIcon className="h-4 w-4 fill-current" />
              </button>
            )}
          </div>
        </FormField>
        <FormField label={t("labWorks.description", "Work")} required error={fieldErrors.description}>
          <div className="flex items-center gap-2">
            <input
              className={inputClass}
              required
              maxLength={255}
              value={description}
              placeholder={t("labWorks.descriptionPlaceholder", "e.g. Zirconia crown")}
              onChange={(event) => setDescription(event.target.value)}
            />
            {canCreateWork && (
              <button
                type="button"
                onClick={() => setIsWorkTypeFormOpen(true)}
                aria-label={t("labWorks.addWork", "Add work")}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-brand-600 hover:bg-brand-50 dark:border-gray-800 dark:text-brand-400 dark:hover:bg-brand-950/40"
              >
                <PlusIcon className="h-4 w-4 fill-current" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {suggestionLabels.map((label) => (
              <WorkChip
                key={label}
                label={label}
                selected={description.trim() !== "" && workNameKey(description) === workNameKey(label)}
                onSelect={() => setDescription(label)}
              />
            ))}
            {workTypes.map((type) => (
              <WorkChip
                key={type.id}
                label={type.name}
                selected={description.trim() !== "" && workNameKey(description) === workNameKey(type.name)}
                onSelect={() => setDescription(type.name)}
                onRemove={canCreateWork ? () => void removeWorkType(type) : undefined}
                removeLabel={t("labWorks.removeWork", "Remove from list")}
                removing={removingWorkTypeId === type.id}
              />
            ))}
            <WorkChip
              label={t("labWorks.other", "Other")}
              selected={
                description.trim() !== "" &&
                !suggestionLabels.some((label) => workNameKey(label) === workNameKey(description)) &&
                !workTypes.some((type) => workNameKey(type.name) === workNameKey(description))
              }
              onSelect={() => setDescription("")}
            />
          </div>
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t("labWorks.sentOn", "Date sent")} required error={fieldErrors.sent_on}>
            <DateInput
              required
              aria-label={t("labWorks.sentOn", "Date sent")}
              className={inputClass}
              value={sentOn}
              onChange={(next) => {
                setSentOn(next);
                applyExpected(next, labId, expectedTouched);
              }}
            />
          </FormField>
          <FormField label={t("labWorks.expectedOn", "Expected back")} required error={fieldErrors.expected_on}>
            <DateInput
              required
              aria-label={t("labWorks.expectedOn", "Expected back")}
              className={inputClass}
              value={expectedOn}
              onChange={(next) => {
                setExpectedTouched(true);
                setExpectedOn(next);
              }}
            />
          </FormField>
        </div>
        {work?.status === "received" && (
          <FormField label={t("labWorks.receivedOn", "Received")} required error={fieldErrors.received_on}>
            <DateInput
              required
              aria-label={t("labWorks.receivedOn", "Received")}
              className={inputClass}
              value={receivedOn}
              onChange={setReceivedOn}
            />
          </FormField>
        )}
        <FormField label={t("labWorks.notes", "Notes")} error={fieldErrors.notes}>
          <textarea className={`${inputClass} h-24 py-2`} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </FormField>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200">
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 disabled:opacity-60"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            {t("common.save", "Save")}
          </button>
        </div>
      </form>
    </Modal>
    <LabWorkTypeFormModal
      isOpen={isWorkTypeFormOpen}
      takenNames={[...suggestionLabels, ...workTypes.map((type) => type.name)]}
      onClose={() => setIsWorkTypeFormOpen(false)}
      onSuccess={(type) => {
        setWorkTypes((current) =>
          [...current.filter((item) => item.id !== type.id), type].sort((a, b) => a.name.localeCompare(b.name))
        );
        setDescription(type.name);
      }}
    />
    <LabFormModal
      nested
      isOpen={isLabFormOpen}
      onClose={() => setIsLabFormOpen(false)}
      onSuccess={(lab) => {
        setLabs((current) =>
          [...current.filter((item) => item.id !== lab.id), lab].sort((a, b) => a.name.localeCompare(b.name))
        );
        setLabId(lab.id);
        if (!expectedTouched) {
          const days = lab.default_turnaround_days;
          setExpectedOn(days === null || days === undefined ? sentOn : addCalendarDays(sentOn, days));
        }
        onLabCreated?.();
      }}
    />
    </>
  );
};

function WorkChip({
  label,
  selected,
  onSelect,
  onRemove,
  removeLabel,
  removing = false,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
  onRemove?: () => void;
  removeLabel?: string;
  removing?: boolean;
}) {
  const tone = selected
    ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300"
    : "border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200";

  if (!onRemove) {
    return (
      <button
        type="button"
        onClick={onSelect}
        className={`px-2.5 py-1 text-xs font-medium rounded-full border hover:bg-gray-50 dark:hover:bg-gray-800 ${tone}`}
      >
        {label}
      </button>
    );
  }

  return (
    <span className={`inline-flex items-center rounded-full border text-xs font-medium ${tone}`}>
      <button type="button" onClick={onSelect} className="px-2.5 py-1 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-s-full">
        {label}
      </button>
      <button
        type="button"
        aria-label={removeLabel}
        disabled={removing}
        onClick={onRemove}
        className="inline-flex h-full items-center pe-1.5 text-gray-400 hover:text-rose-600 disabled:opacity-40"
      >
        <CloseIcon className="h-3 w-3" />
      </button>
    </span>
  );
}
