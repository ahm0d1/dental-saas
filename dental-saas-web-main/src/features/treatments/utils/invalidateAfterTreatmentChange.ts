import { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/queryKeys";

export interface TreatmentInvalidationTarget {
  patientId: string;
  treatmentId: string;
}

export async function invalidateAfterTreatmentChange(
  queryClient: QueryClient,
  { patientId, treatmentId }: TreatmentInvalidationTarget
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.patients.treatments(patientId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.patients.odontogram(patientId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.patientTreatments.detail(treatmentId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.patientTreatments.invoiceSummary(treatmentId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.invoices.byPatient(patientId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.invoices.all }),
  ]);
}
