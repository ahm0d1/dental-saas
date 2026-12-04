"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { InventoryItem } from "@/types";
import { CreateInventoryItemPayload, UpdateInventoryItemPayload, inventoryApi } from "../api/inventoryApi";
import {
  getInventoryFormValidationErrors,
  InventoryFormValidationKey,
} from "../utils/inventoryFormValidation";
import { DateInput } from "@/components/form/DateInput";

interface InventoryFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  item?: InventoryItem | null;
  onSuccess: () => void;
}

export const InventoryFormModal: React.FC<InventoryFormModalProps> = ({
  isOpen,
  onClose,
  item,
  onSuccess,
}) => {
  const { t, formatCurrency } = useLocale();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [costPrice, setCostPrice] = useState<number | "">("");
  const [expiryDate, setExpiryDate] = useState("");
  const [supplier, setSupplier] = useState("");
  const [minimumThreshold, setMinimumThreshold] = useState<number | "">("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (item) {
      setName(item.name || "");
      setUnit(item.unit || "");
      setCostPrice(item.cost_price ?? "");
      setExpiryDate(item.expiry_date ?? "");
      setSupplier(item.supplier ?? "");
      setMinimumThreshold(
        item.minimum_threshold !== null && item.minimum_threshold !== undefined
          ? item.minimum_threshold
          : ""
      );
    } else {
      setName("");
      setUnit("");
      setCostPrice("");
      setExpiryDate("");
      setSupplier("");
      setMinimumThreshold("");
    }
    setGeneralError(null);
    setFieldErrors({});
  }, [item, isOpen]);

  const isEdit = !!item;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    const validationKeys = getInventoryFormValidationErrors(
      {
        name,
        unit,
        costPrice,
        expiryDate,
        supplier,
        minimumThreshold,
      },
      { requireCostPrice: true }
    );

    if (Object.keys(validationKeys).length > 0) {
      const mapped: Record<string, string[]> = {};
      (Object.entries(validationKeys) as [InventoryFormValidationKey, string][]).forEach(
        ([field, key]) => {
          mapped[field] = [t(key, "Invalid value")];
        }
      );
      setFieldErrors(mapped);
      return;
    }

    const minThresholdVal = minimumThreshold === "" ? null : Number(minimumThreshold);
    const costPriceVal = costPrice === "" ? undefined : Number(costPrice);
    const expiryVal = expiryDate.trim() === "" ? null : expiryDate.trim();
    const supplierVal = supplier.trim() === "" ? null : supplier.trim();

    setIsSubmitting(true);

    try {
      if (item) {
        const payload: UpdateInventoryItemPayload = {
          unit: unit.trim(),
          cost_price: costPriceVal,
          expiry_date: expiryVal,
          supplier: supplierVal,
          minimum_threshold: minThresholdVal,
        };
        if (name.trim() !== item.name) {
          payload.name = name.trim();
        }

        await inventoryApi.updateInventoryItem(item.id, payload);
        toast.success(t("inventory.updateSuccess", "Inventory item updated successfully"));
      } else {
        const payload: CreateInventoryItemPayload = {
          name: name.trim(),
          unit: unit.trim(),
          cost_price: costPriceVal as number,
          expiry_date: expiryVal,
          supplier: supplierVal,
          minimum_threshold: minThresholdVal,
        };

        await inventoryApi.createInventoryItem(payload);
        toast.success(t("inventory.createSuccess", "Inventory item created successfully"));
      }
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
        }
      } else {
        setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={
        isEdit
          ? t("inventory.editTitle", "Edit Inventory Item")
          : t("inventory.createTitle", "Add New Inventory Item")
      }
      className="max-w-md p-6"
    >
      <FormErrorAlert message={generalError} errors={fieldErrors} />

      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label={t("inventory.name", "Item Name")} required error={fieldErrors.name}>
          <input
            type="text"
            required
            maxLength={255}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("inventory.namePlaceholder", "e.g. Dental Anesthetic Cartridges, Latex Gloves")}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <FormField
          label={t("inventory.unit", "Unit of Measurement")}
          required
          error={fieldErrors.unit}
          hint={t("inventory.unitHint", "e.g. Box, Pack, Bottle, Vial, Pieces")}
        >
          <input
            type="text"
            required
            maxLength={50}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder={t("inventory.unitPlaceholder", "e.g. Box")}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <FormField
          label={t("inventory.costPrice", "Cost Price (per unit)")}
          required={!isEdit}
          error={fieldErrors.cost_price}
          hint={t("inventory.costPriceHint", "Purchase cost for one unit — not billed to patients")}
        >
          <input
            type="number"
            min={0}
            step="0.01"
            value={costPrice}
            onChange={(e) => setCostPrice(e.target.value === "" ? "" : Number(e.target.value))}
            placeholder={formatCurrency(0)}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden font-mono"
          />
        </FormField>

        <FormField label={t("inventory.expiryDate", "Expiry Date (Optional)")} error={fieldErrors.expiry_date}>
          <DateInput
            value={expiryDate}
            onChange={setExpiryDate}
            aria-label={t("inventory.expiryDate", "Expiry Date (Optional)")}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <FormField label={t("inventory.supplier", "Supplier (Optional)")} error={fieldErrors.supplier}>
          <input
            type="text"
            maxLength={255}
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
            placeholder={t("inventory.supplierPlaceholder", "e.g. Dental Supply Co.")}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <FormField
          label={t("inventory.minimumThreshold", "Low Stock Alert Threshold (Optional)")}
          error={fieldErrors.minimum_threshold}
          hint={t("inventory.thresholdHint", "Triggers low stock alert when current stock drops below this value")}
        >
          <input
            type="number"
            min={0}
            step="0.01"
            value={minimumThreshold}
            onChange={(e) => setMinimumThreshold(e.target.value === "" ? "" : Number(e.target.value))}
            placeholder="10"
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            <span>
              {isEdit ? t("common.saveChanges", "Save Changes") : t("inventory.createButton", "Add Item")}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
