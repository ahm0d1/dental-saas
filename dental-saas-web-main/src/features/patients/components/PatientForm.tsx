"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Patient } from "@/types";
import { PatientRegistrationForm } from "./PatientRegistrationForm";

interface PatientFormProps {
  patient?: Patient | null;
}

export const PatientForm: React.FC<PatientFormProps> = ({ patient }) => {
  const router = useRouter();

  return (
    <PatientRegistrationForm
      patient={patient}
      variant="page"
      onCancel={() => router.push("/patients")}
    />
  );
};
