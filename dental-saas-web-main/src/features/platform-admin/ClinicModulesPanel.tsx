"use client";

import { FormEvent, useState } from "react";
import Button from "@/components/ui/button/Button";
import { useLocale, useToast } from "@/hooks";
import { CLINIC_MODULES, type ClinicModule } from "@/lib/clinicModules";
import { platformApi, PlatformApiError } from "./api";
import type { ClinicSummary } from "./types";
import { Panel } from "./ui";
import Checkbox from "@/components/form/input/Checkbox";

const MODULE_LABELS: Record<ClinicModule, string> = {
  inventory: "Inventory",
  prescriptions: "Prescriptions & medicines",
  labs: "Lab works",
  waitlist: "Waitlist",
  treasury: "Treasury",
  online_booking: "Online booking portal",
  whatsapp: "WhatsApp messages",
};

/**
 * Turns modules off for one clinic. Mount it with a key that changes when the saved list
 * changes, so it starts again from the saved value.
 */
export function ClinicModulesPanel({ clinic, onSaved }: { clinic: ClinicSummary; onSaved: (clinic: ClinicSummary) => void }) {
  const { t } = useLocale();
  const { toast } = useToast();
  const [disabled, setDisabled] = useState<string[]>(clinic.disabled_modules ?? []);
  const [busy, setBusy] = useState(false);

  const toggle = (module: ClinicModule) => {
    setDisabled((current) => (current.includes(module) ? current.filter((value) => value !== module) : [...current, module]));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const updated = await platformApi.updateClinic(clinic.id, { disabled_modules: disabled });
      onSaved(updated);
      toast.success(t("platformAdmin.modulesSaved", "Clinic modules saved."));
    } catch (err: unknown) {
      toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.updateFailed", "Update failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={t("platformAdmin.modulesTitle", "Clinic modules")}>
      <p className="mb-3 text-sm text-gray-500">
        {t(
          "platformAdmin.modulesHint",
          "Unchecked modules are hidden from this clinic. Their data is kept and comes back when the module is turned on again. Payments and expenses keep working without the treasury.",
        )}
      </p>
      <form onSubmit={(event) => void save(event)} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CLINIC_MODULES.map((module) => (
            <label key={module} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
              <Checkbox
                checked={!disabled.includes(module)}
                onChange={() => toggle(module)}
              />
              {t(`platformAdmin.modules.${module}`, MODULE_LABELS[module])}
            </label>
          ))}
        </div>
        <Button size="sm" disabled={busy}>{t("platformAdmin.saveModules", "Save modules")}</Button>
      </form>
    </Panel>
  );
}
