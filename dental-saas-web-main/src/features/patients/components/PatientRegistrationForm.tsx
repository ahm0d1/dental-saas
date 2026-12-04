"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CollapsibleSection } from "@/components/common/CollapsibleSection";
import { AutoGrowTextarea } from "@/components/common/AutoGrowTextarea";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useEnumLabels, useLocale, usePermissions, useToast } from "@/hooks";
import { ApiError, apiCache } from "@/lib/api";
import { Gender, Patient } from "@/types";
import { UserIcon } from "@/icons";
import { patientsApi } from "../api/patientsApi";
import { buildPatientPayload } from "../utils/patientFormPayload";
import { BirthDateField, isBirthDateValidForSubmit } from "./BirthDateField";
import { PhoneField } from "./PhoneField";
import { AddressField } from "./AddressField";
import {
  MedicalHistoryInput,
  medicalHistoryBadgeCount,
  medicalHistoryCollapsedSummary,
  parseMedicalHistory,
} from "./MedicalHistoryInput";
import {
  PatientXrayScansSection,
  PendingXrayFile,
  XrayUploadProgressItem,
} from "./PatientXrayScansSection";
import {
  revokePendingXrayPreviews,
  uploadPendingXrayFiles,
} from "../utils/uploadPendingXrayFiles";

const fieldInputClassName =
  "w-full h-11 px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden";

const textareaClassName =
  "w-full px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden";

export type PatientRegistrationFormVariant = "page" | "modal";

export interface PatientRegistrationFormProps {
  patient?: Patient | null;
  variant?: PatientRegistrationFormVariant;
  onCancel: () => void;
  /** Called with the saved patient. The page variant still redirects after this. */
  onSuccess?: (patient: Patient) => void;
  showPageHeader?: boolean;
}

type SubmitIntent = "save" | "saveAndBook";

export const PatientRegistrationForm: React.FC<PatientRegistrationFormProps> = ({
  patient,
  variant = "page",
  onCancel,
  onSuccess,
  showPageHeader = variant === "page",
}) => {
  const { t } = useLocale();
  const { toast } = useToast();
  const { getOptions } = useEnumLabels();
  const router = useRouter();
  const { canCreateToothRecord } = usePermissions();

  const genderOptions = getOptions("gender", ["male", "female"] as const);
  const isEdit = !!patient;

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const birthRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const formId = `patient-form-${useId().replace(/:/g, "")}`;

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  // New patients start as "male" so one option is always selected; edits keep the saved value.
  const [gender, setGender] = useState<Gender | "">("male");
  const [address, setAddress] = useState("");
  const [addressSuggestions, setAddressSuggestions] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [whatsappOptOut, setWhatsappOptOut] = useState(false);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [selectedConditions, setSelectedConditions] = useState<string[]>([]);
  const [hasOtherCondition, setHasOtherCondition] = useState(false);
  const [otherConditionText, setOtherConditionText] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitIntent, setSubmitIntent] = useState<SubmitIntent | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [pendingXrayFiles, setPendingXrayFiles] = useState<PendingXrayFile[]>([]);
  const [xrayUploadProgress, setXrayUploadProgress] = useState<XrayUploadProgressItem[]>([]);

  useEffect(() => {
    nameRef.current?.focus();
  }, [patient]);

  // Suggestions are a convenience: if they fail to load, the field stays a plain input.
  useEffect(() => {
    let active = true;
    patientsApi
      .getAddressSuggestions()
      .then((list) => {
        if (active) setAddressSuggestions(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (patient) {
      setFullName(patient.full_name || "");
      setPhone(patient.phone || "");
      setDateOfBirth(patient.date_of_birth || "");
      setGender(patient.gender || "");
      setAddress(patient.address || "");
      setNotes(patient.notes || "");
      setWhatsappOptOut(patient.whatsapp_opt_out === true);
      const parsed = parseMedicalHistory(patient.medical_history);
      setAllergies(parsed.allergies);
      setSelectedConditions(parsed.selectedConditions);
      setHasOtherCondition(parsed.hasOtherCondition);
      setOtherConditionText(parsed.otherConditionText);
    } else {
      setFullName("");
      setPhone("");
      setDateOfBirth("");
      setGender("male");
      setAddress("");
      setNotes("");
      setWhatsappOptOut(false);
      setAllergies([]);
      setSelectedConditions([]);
      setHasOtherCondition(false);
      setOtherConditionText("");
    }
    setGeneralError(null);
    setFieldErrors({});
    setXrayUploadProgress([]);
    if (!patient) {
      setPendingXrayFiles((prev) => {
        revokePendingXrayPreviews(prev);
        return [];
      });
    }
  }, [patient]);

  useEffect(() => {
    return () => revokePendingXrayPreviews(pendingXrayFiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patientFieldLabels = {
    full_name: t("patients.fullName", "Full Name"),
    phone: t("patients.phone", "Phone"),
    date_of_birth: t("patients.dateOfBirth", "Date of Birth"),
    gender: t("patients.gender", "Gender"),
    address: t("patients.address", "Address"),
    notes: t("patients.notes", "Notes"),
    medical_history: t("patients.medicalHistory", "Medical History"),
  };

  const medBadge = medicalHistoryBadgeCount(
    allergies,
    selectedConditions,
    hasOtherCondition,
    otherConditionText
  );
  const medSummary = medicalHistoryCollapsedSummary(
    allergies,
    selectedConditions,
    hasOtherCondition,
    otherConditionText,
    t
  );

  const focusFirstInvalid = (errors: Record<string, string[]>) => {
    const order = ["full_name", "phone", "date_of_birth", "gender", "address", "medical_history", "notes"];
    for (const key of order) {
      if (errors[key]?.length) {
        const el = formRef.current?.querySelector(`[data-field="${key}"]`) as HTMLElement | null;
        el?.focus();
        return;
      }
    }
  };

  const runSubmit = async (intent: SubmitIntent) => {
    if (isSubmitting) return;
    setGeneralError(null);
    setFieldErrors({});

    const clientErrors: Record<string, string[]> = {};
    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      clientErrors.phone = [t("patients.phoneRequired", "Phone number is required")];
    } else if (!/^\d{1,11}$/.test(trimmedPhone)) {
      clientErrors.phone = [t("patients.phoneDigits", "Phone number must be at most 11 digits.")];
    }
    const birthMissing = !dateOfBirth.trim();
    const birthInvalid = !birthMissing && !isBirthDateValidForSubmit(dateOfBirth);
    if (birthMissing) {
      clientErrors.date_of_birth = [t("patients.ageRequired", "Age is required")];
    }
    if (!gender) {
      clientErrors.gender = [t("patients.genderRequired", "Gender is required")];
    }
    if (!address.trim()) {
      clientErrors.address = [t("patients.addressRequired", "Address is required")];
    }
    if (Object.keys(clientErrors).length > 0 || birthInvalid) {
      setFieldErrors(clientErrors);
      if (clientErrors.phone) phoneRef.current?.focus();
      else if (birthMissing || birthInvalid) birthRef.current?.focus();
      else {
        const key = clientErrors.gender ? "gender" : "address";
        formRef.current?.querySelector<HTMLElement>(`[data-field="${key}"]`)?.focus();
      }
      return;
    }

    const payload = buildPatientPayload({
      fullName,
      phone,
      dateOfBirth,
      gender,
      address,
      notes,
      allergies,
      selectedConditions,
      hasOtherCondition,
      otherConditionText,
      whatsappOptOut,
    });

    setIsSubmitting(true);
    setSubmitIntent(intent);

    try {
      if (patient) {
        const updated = await patientsApi.updatePatient(patient.id, payload);
        toast.success(t("patients.updateSuccess", "Patient updated successfully"));
        if (updated.phone_warning) toast.warning(updated.phone_warning);
        apiCache.invalidate("picker:patients");
        onSuccess?.(updated);
        if (variant === "page") router.push(`/patients/${patient.id}`);
      } else {
        const created = await patientsApi.createPatient(payload);
        toast.success(t("patients.createSuccess", "Patient created successfully"));
        if (created.phone_warning) toast.warning(created.phone_warning);
        apiCache.invalidate("picker:patients");

        let failedUploads = 0;
        if (canCreateToothRecord && pendingXrayFiles.length > 0) {
          failedUploads = await uploadPendingXrayFiles(
            created.id,
            pendingXrayFiles,
            setXrayUploadProgress
          );
          revokePendingXrayPreviews(pendingXrayFiles);
          setPendingXrayFiles([]);
        }

        if (failedUploads > 0) {
          const warning = t(
            "patients.xrayPartialUploadWarning",
            "The patient was saved, but some X-ray files could not be uploaded. You can retry from the patient profile."
          );
          if (variant === "modal") {
            setGeneralError(warning);
            return;
          }
          toast.warning(warning);
          onSuccess?.(created);
          router.push(`/patients/${created.id}`);
          return;
        }

        onSuccess?.(created);
        if (variant === "page" && intent === "saveAndBook") {
          router.push(`/appointments/new?patient_id=${created.id}`);
        } else if (variant === "page") {
          router.push("/patients");
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
          focusFirstInvalid(err.errors);
        }
      } else {
        setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
      setSubmitIntent(null);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSubmit("save");
  };

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Enter") return;
    const target = e.target as HTMLElement;
    if (target.tagName === "TEXTAREA") return;
    if (target.tagName === "BUTTON" && (target as HTMLButtonElement).type === "button") return;
    e.preventDefault();
    formRef.current?.requestSubmit();
  };

  const isPage = variant === "page";
  const cardClass =
    "rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900";
  const sideCardClass = isPage ? cardClass : "rounded-xl border border-gray-200 p-4 dark:border-gray-800";

  const formBody = (
    <form
      ref={formRef}
      id={formId}
      onSubmit={handleFormSubmit}
      onKeyDown={handleFormKeyDown}
      className={
        isPage
          ? "grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] lg:items-start"
          : "space-y-4 pb-24"
      }
      noValidate
    >
      <section className={isPage ? cardClass : "space-y-4"}>
        <h2
          className={`flex items-center gap-2 font-semibold text-gray-800 dark:text-white ${
            isPage ? "mb-5 text-base" : "text-sm"
          }`}
        >
          {isPage && <UserIcon className="size-5 text-brand-500" />}
          {t("patients.basicInfo", "Basic info")}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
          <FormField label={t("patients.fullName", "Full Name")} required error={fieldErrors.full_name}>
            <input
              ref={nameRef}
              data-field="full_name"
              type="text"
              required
              maxLength={255}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t("patients.namePlaceholder", "e.g. John Doe")}
              className={fieldInputClassName}
            />
          </FormField>

          <div data-field="phone">
            <PhoneField
              label={t("patients.phone", "Phone Number")}
              required
              error={fieldErrors.phone}
              value={phone}
              onChange={setPhone}
              excludePatientId={patient?.id}
              inputRef={phoneRef}
            />
          </div>

          <div data-field="date_of_birth">
            <BirthDateField
              label={t("patients.dateOfBirth", "Date of Birth")}
              required
              error={fieldErrors.date_of_birth}
              value={dateOfBirth}
              onChange={setDateOfBirth}
              inputRef={birthRef}
            />
          </div>

          <FormField label={t("patients.gender", "Gender")} required error={fieldErrors.gender}>
            <div
              role="radiogroup"
              aria-label={t("patients.gender", "Gender")}
              className="grid h-11 grid-cols-2 gap-1 rounded-[10px] border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-gray-900"
            >
              {genderOptions.map((opt) => {
                const selected = gender === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-field="gender"
                    onClick={() => setGender(opt.value)}
                    className={`rounded-lg text-sm font-medium transition-colors ${
                      selected
                        ? "bg-brand-500 text-white shadow-theme-xs"
                        : "text-gray-600 hover:bg-white dark:text-gray-300 dark:hover:bg-gray-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </FormField>

          <FormField
            label={t("patients.address", "Address")}
            required
            error={fieldErrors.address}
            className="sm:col-span-2"
          >
            <AddressField
              required
              value={address}
              onChange={setAddress}
              suggestions={addressSuggestions}
              placeholder={t("patients.addressPlaceholder", "Street, building, city...")}
            />
          </FormField>

          <FormField label={t("patients.notes", "Notes")} error={fieldErrors.notes} className="sm:col-span-2">
            <div data-field="notes">
              <AutoGrowTextarea
                minRows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("patients.notesPlaceholder", "Clinical or administrative notes...")}
                className={textareaClassName}
              />
            </div>
          </FormField>

          <label className="sm:col-span-2 flex cursor-pointer items-start gap-3 text-sm text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              role="switch"
              checked={whatsappOptOut}
              onChange={(e) => setWhatsappOptOut(e.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-gray-200 transition-colors peer-checked:bg-brand-500 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500/40 dark:bg-gray-700 after:absolute after:start-0.5 after:size-4 after:rounded-full after:bg-white after:shadow-theme-xs after:transition-transform ltr:peer-checked:after:translate-x-4 rtl:peer-checked:after:-translate-x-4"
            />
            <span>
              {t("patients.whatsappOptOut", "Does not want WhatsApp messages")}
              <span className="block text-xs text-gray-500 dark:text-gray-400">
                {t("patients.whatsappOptOutHint", "Tick this when the patient asks to stop appointment reminders and confirmations.")}
              </span>
            </span>
          </label>
        </div>
      </section>

      <div className={isPage ? "space-y-5" : "space-y-4"}>
        <CollapsibleSection
          title={t("patients.medicalHistory", "Medical history")}
          badgeCount={medBadge}
          summary={medSummary}
          className={isPage ? "!rounded-2xl shadow-theme-xs" : ""}
        >
          <div data-field="medical_history" className="pt-3">
            <MedicalHistoryInput
              allergies={allergies}
              onChangeAllergies={setAllergies}
              selectedConditions={selectedConditions}
              onChangeSelectedConditions={setSelectedConditions}
              hasOtherCondition={hasOtherCondition}
              onChangeHasOtherCondition={setHasOtherCondition}
              otherConditionText={otherConditionText}
              onChangeOtherConditionText={setOtherConditionText}
              error={fieldErrors.medical_history}
            />
          </div>
        </CollapsibleSection>

        {canCreateToothRecord && (
          <section className={sideCardClass}>
            <h3 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white">
              {t("patients.xraySectionTitle", "X-rays / files")}
            </h3>
            {isEdit && patient ? (
              <PatientXrayScansSection patientId={patient.id} showHeading={false} dropzone />
            ) : (
              <PatientXrayScansSection
                pendingFiles={pendingXrayFiles}
                onPendingFilesChange={setPendingXrayFiles}
                uploadProgress={xrayUploadProgress.length > 0 ? xrayUploadProgress : undefined}
                showHeading={false}
                dropzone
              />
            )}
          </section>
        )}
      </div>

      {!showPageHeader && (
        <div
          className={`sticky bottom-0 z-10 py-3 mt-4 border-t border-gray-200 dark:border-gray-800 bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm ${
            variant === "modal" ? "-mx-6 px-6" : "-mx-6 sm:-mx-8 px-6 sm:px-8"
          }`}
        >
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 rounded-lg transition-colors"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors"
            >
              {isSubmitting && submitIntent === "save" && <ToothSpinner size={16} color="#ffffff" />}
              <span>
                {isEdit
                  ? t("common.saveChanges", "Save Changes")
                  : t("patients.createButton", "Register Patient")}
              </span>
            </button>
          </div>
        </div>
      )}
    </form>
  );

  if (!showPageHeader) {
    return (
      <>
        <FormErrorAlert message={generalError} errors={fieldErrors} fieldLabels={patientFieldLabels} />
        {formBody}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 mb-1">
            <button
              type="button"
              onClick={() => router.push("/patients")}
              className="hover:text-brand-500 transition-colors"
            >
              {t("nav.patients", "Patients")}
            </button>
            {isEdit && patient && (
              <>
                <span>/</span>
                <button
                  type="button"
                  onClick={() => router.push(`/patients/${patient.id}`)}
                  className="hover:text-brand-500 transition-colors"
                >
                  {patient.full_name}
                </button>
              </>
            )}
            <span>/</span>
            <span className="text-gray-700 dark:text-gray-200">
              {isEdit
                ? t("patients.editTitle", "Edit Patient Record")
                : t("patients.createTitle", "Register New Patient")}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {isEdit
              ? t("patients.editTitle", "Edit Patient Record")
              : t("patients.createTitle", "Register New Patient")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {isEdit
              ? t("patients.editSubtitle", "Update patient information and medical records.")
              : t("patients.createSubtitle", "Fill in the details below to add a new patient to the clinic.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="h-11 px-5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-full hover:bg-gray-50 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800 transition-colors"
          >
            {t("common.cancel", "Cancel")}
          </button>
          {!isEdit && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void runSubmit("saveAndBook")}
              className="inline-flex items-center gap-2 h-11 px-5 text-sm font-medium text-brand-700 bg-white border border-brand-200 rounded-full hover:bg-brand-50 disabled:opacity-50 dark:bg-gray-900 dark:text-brand-300 dark:border-brand-800 dark:hover:bg-brand-950/40 transition-colors"
            >
              {isSubmitting && submitIntent === "saveAndBook" && <ToothSpinner size={16} color="currentColor" />}
              {t("patients.registerAndBook", "Register and book appointment")}
            </button>
          )}
          <button
            type="submit"
            form={formId}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 h-11 px-6 text-sm font-medium text-white bg-brand-500 rounded-full hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors"
          >
            {isSubmitting && submitIntent === "save" && <ToothSpinner size={16} color="#ffffff" />}
            <span>
              {isEdit
                ? t("common.saveChanges", "Save Changes")
                : t("patients.createButton", "Register Patient")}
            </span>
          </button>
        </div>
      </div>

      <FormErrorAlert message={generalError} errors={fieldErrors} fieldLabels={patientFieldLabels} />
      {formBody}
    </div>
  );
};
