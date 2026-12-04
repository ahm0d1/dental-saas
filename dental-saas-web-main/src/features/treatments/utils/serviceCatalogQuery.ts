import type { TreatmentTemplateListParams } from "@/features/treatments/api/treatmentsApi";

export type ServiceCatalogKind = "clinical" | "visit";

export function serviceCatalogListParams(kind: ServiceCatalogKind): TreatmentTemplateListParams {
  return {
    kind,
    active: true,
    paginate: "false",
  };
}
