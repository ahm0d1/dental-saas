import { UpdateAppointmentStatusPayload } from "@/features/appointments/api/appointmentsApi";
import { Appointment, DoctorAvailability, User } from "@/types";

function checkInSortRank(doctor: DoctorAvailability): number {
  if (doctor.state === "busy") {
    return 2;
  }
  if (doctor.works_today === false) {
    return 1;
  }
  return 0;
}

export function sortDoctorsForCheckIn(doctors: DoctorAvailability[]): DoctorAvailability[] {
  return [...doctors].sort((a, b) => {
    const rankDiff = checkInSortRank(a) - checkInSortRank(b);
    if (rankDiff !== 0) {
      return rankDiff;
    }

    if (a.waiting_count !== b.waiting_count) {
      return a.waiting_count - b.waiting_count;
    }

    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

export function resolveInitialDoctorSelection(
  doctors: DoctorAvailability[],
  appointmentDoctorId: string,
): string {
  if (!appointmentDoctorId) {
    return "";
  }
  return doctors.some((doctor) => doctor.id === appointmentDoctorId) ? appointmentDoctorId : "";
}

export function buildCheckInStatusPayload(
  appointmentDoctorId: string,
  selectedDoctorId: string,
): UpdateAppointmentStatusPayload {
  const payload: UpdateAppointmentStatusPayload = { status: "checked_in" };
  if (selectedDoctorId && selectedDoctorId !== appointmentDoctorId) {
    payload.doctor_id = selectedDoctorId;
  }
  return payload;
}

export function canConfirmCheckIn(selectedDoctorId: string): boolean {
  return selectedDoctorId.trim().length > 0;
}

/** Mirrors AppointmentPolicy::userCanCheckIn for status → checked_in. */
export function canUserCheckInAppointment(
  user: Pick<User, "id" | "role"> | null | undefined,
  appointment: Pick<Appointment, "doctor_id">,
): boolean {
  if (!user?.role) {
    return false;
  }
  if (user.role === "owner" || user.role === "receptionist") {
    return true;
  }
  if (user.role === "doctor") {
    return user.id === appointment.doctor_id;
  }
  return false;
}

export function canConfirmReassignDoctor(
  currentDoctorId: string,
  selectedDoctorId: string,
): boolean {
  return (
    selectedDoctorId.trim().length > 0 && selectedDoctorId !== currentDoctorId
  );
}
