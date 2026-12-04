import { Gender } from "@/types";
import { CreatePatientPayload } from "../api/patientsApi";
import { serializeMedicalHistory } from "../components/MedicalHistoryInput";

export function buildPatientPayload(input: {
  fullName: string;
  phone: string;
  dateOfBirth: string;
  gender: Gender | "";
  address: string;
  notes: string;
  allergies: string[];
  selectedConditions: string[];
  hasOtherCondition: boolean;
  otherConditionText: string;
  whatsappOptOut?: boolean;
}): CreatePatientPayload {
  return {
    full_name: input.fullName.trim(),
    phone: input.phone.trim(),
    date_of_birth: input.dateOfBirth || null,
    gender: input.gender ? input.gender : null,
    address: input.address.trim() || null,
    notes: input.notes.trim() || null,
    medical_history: serializeMedicalHistory(
      input.allergies,
      input.selectedConditions,
      input.hasOtherCondition,
      input.otherConditionText
    ),
    ...(input.whatsappOptOut === undefined ? {} : { whatsapp_opt_out: input.whatsappOptOut }),
  };
}
