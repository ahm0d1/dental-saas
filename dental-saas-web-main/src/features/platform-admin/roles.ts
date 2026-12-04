export const clinicRoles = ["owner", "doctor", "receptionist"] as const;

export type ClinicRole = (typeof clinicRoles)[number];
