"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Lab } from "@/types";
import { labsApi } from "../api/labsApi";

const inputClass =
  "w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

interface LabFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  lab?: Lab | null;
  nested?: boolean;
  onSuccess: (lab: Lab) => void;
}

export const LabFormModal: React.FC<LabFormModalProps> = ({ isOpen, onClose, lab, nested = false, onSuccess }) => {
  const { t } = useLocale();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [address, setAddress] = useState("");
  const [turnaround, setTurnaround] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    setName(lab?.name ?? "");
    setPhone(lab?.phone ?? "");
    setContactPerson(lab?.contact_person ?? "");
    setAddress(lab?.address ?? "");
    setTurnaround(lab?.default_turnaround_days === null || lab?.default_turnaround_days === undefined ? "" : String(lab.default_turnaround_days));
    setNotes(lab?.notes ?? "");
    setGeneralError(null);
    setFieldErrors({});
  }, [lab, isOpen]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setGeneralError(null);
    setFieldErrors({});
    setIsSubmitting(true);

    const payload = {
      name: name.trim(),
      phone: phone.trim(),
      contact_person: contactPerson.trim() || null,
      address: address.trim() || null,
      default_turnaround_days: turnaround.trim() === "" ? null : Number(turnaround),
      notes: notes.trim() || null,
    };

    try {
      const saved = lab
        ? await labsApi.updateLab(lab.id, payload)
        : await labsApi.createLab(payload);
      toast.success(lab ? t("labs.updateSuccess", "Lab updated.") : t("labs.createSuccess", "Lab saved."));
      onSuccess(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setGeneralError(t("labs.saveError", "Could not save the lab."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      nested={nested}
      busy={isSubmitting}
      title={lab ? t("labs.edit", "Edit lab") : t("labs.add", "Add lab")}
      className="max-w-lg p-6"
    >
      <FormErrorAlert
        message={generalError}
        errors={fieldErrors}
        fieldLabels={{
          name: t("labs.name", "Lab name"),
          phone: t("labs.phone", "Phone"),
          contact_person: t("labs.contactPerson", "Contact person"),
          address: t("labs.address", "Address"),
          default_turnaround_days: t("labs.turnaround", "Default turnaround (days)"),
          notes: t("labs.notes", "Notes"),
        }}
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label={t("labs.name", "Lab name")} required error={fieldErrors.name}>
          <input className={inputClass} required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label={t("labs.phone", "Phone")} required error={fieldErrors.phone}>
          <input className={inputClass} required maxLength={50} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </FormField>
        <FormField label={t("labs.contactPerson", "Contact person")} error={fieldErrors.contact_person}>
          <input className={inputClass} maxLength={255} value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
        </FormField>
        <FormField label={t("labs.address", "Address")} error={fieldErrors.address}>
          <input className={inputClass} maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} />
        </FormField>
        <FormField
          label={t("labs.turnaround", "Default turnaround (days)")}
          hint={t("labs.turnaroundHint", "Used to suggest the expected return date. Leave blank if it varies.")}
          error={fieldErrors.default_turnaround_days}
        >
          <input
            className={inputClass}
            type="number"
            min={0}
            max={365}
            value={turnaround}
            onChange={(e) => setTurnaround(e.target.value)}
          />
        </FormField>
        <FormField label={t("labs.notes", "Notes")} error={fieldErrors.notes}>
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
  );
};
