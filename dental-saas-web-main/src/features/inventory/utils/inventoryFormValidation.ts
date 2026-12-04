export type InventoryFormFieldValues = {
  name: string;
  unit: string;
  costPrice: number | "";
  expiryDate: string;
  supplier: string;
  minimumThreshold: number | "";
};

export type InventoryFormValidationKey =
  | "name"
  | "unit"
  | "cost_price"
  | "minimum_threshold";

/** Returns field -> i18n message key (under inventory.validation.*). */
export function getInventoryFormValidationErrors(
  values: InventoryFormFieldValues,
  options: { requireCostPrice: boolean }
): Partial<Record<InventoryFormValidationKey, string>> {
  const errors: Partial<Record<InventoryFormValidationKey, string>> = {};

  if (!values.name.trim()) {
    errors.name = "inventory.validation.nameRequired";
  }

  if (!values.unit.trim()) {
    errors.unit = "inventory.validation.unitRequired";
  }

  if (options.requireCostPrice) {
    if (values.costPrice === "" || values.costPrice === null || values.costPrice === undefined) {
      errors.cost_price = "inventory.validation.costPriceRequired";
    } else if (Number(values.costPrice) < 0) {
      errors.cost_price = "inventory.validation.costPriceNegative";
    }
  } else if (values.costPrice !== "" && Number(values.costPrice) < 0) {
    errors.cost_price = "inventory.validation.costPriceNegative";
  }

  if (
    values.minimumThreshold !== "" &&
    values.minimumThreshold !== null &&
    values.minimumThreshold !== undefined &&
    Number(values.minimumThreshold) < 0
  ) {
    errors.minimum_threshold = "inventory.validation.thresholdNegative";
  }

  return errors;
}

export function isInventoryExpiryPast(expiryDate: string | null | undefined): boolean {
  if (!expiryDate) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(`${expiryDate}T00:00:00`);
  return !Number.isNaN(expiry.getTime()) && expiry < today;
}
