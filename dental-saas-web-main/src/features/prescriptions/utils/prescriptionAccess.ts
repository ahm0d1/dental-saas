export function canMutatePrescription(input: {
  canWrite: boolean;
  role: string | null | undefined;
  userId: string | null | undefined;
  doctorId: string;
}): boolean {
  if (!input.canWrite) return false;
  if (input.role === "owner") return true;
  return Boolean(input.userId && input.userId === input.doctorId);
}
