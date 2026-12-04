"use client";

import { useQuery } from "@tanstack/react-query";
import { appointmentsApi } from "@/features/appointments/api/appointmentsApi";
import { localDayRangeIso } from "@/features/appointments/utils/localDayRange";
import { queryKeys } from "@/lib/query/queryKeys";
import { Appointment } from "@/types";

export interface UseDoctorDayAppointmentsOptions {
  doctorId: string;
  date: string;
  enabled?: boolean;
  /** Excluded from the booked list (edit mode — current appointment). */
  excludeAppointmentId?: string | null;
}

async function fetchDoctorDayAppointments(
  doctorId: string,
  date: string
): Promise<Appointment[]> {
  const { date_from, date_to } = localDayRangeIso(date);
  const perPage = 100;
  let page = 1;
  let lastPage = 1;
  const items: Appointment[] = [];

  do {
    const result = await appointmentsApi.getAppointments({
      doctor_id: doctorId,
      date_from,
      date_to,
      per_page: perPage,
      page,
      sort: "scheduled_at",
    });
    items.push(...(result.items ?? []));
    lastPage = result.meta?.last_page ?? 1;
    page += 1;
  } while (page <= lastPage);

  return items;
}

export function filterBookedAppointments(
  appointments: Appointment[],
  excludeAppointmentId?: string | null
): Pick<Appointment, "scheduled_at" | "duration_minutes">[] {
  return appointments
    .filter((a) => a.status !== "cancelled")
    .filter((a) => !excludeAppointmentId || a.id !== excludeAppointmentId)
    .map((a) => ({
      scheduled_at: a.scheduled_at,
      duration_minutes: a.duration_minutes,
    }));
}

export function useDoctorDayAppointments({
  doctorId,
  date,
  enabled = true,
  excludeAppointmentId,
}: UseDoctorDayAppointmentsOptions) {
  const canFetch = Boolean(doctorId && date) && enabled;

  const query = useQuery({
    queryKey: queryKeys.appointments.doctorDay(doctorId, date),
    queryFn: () => fetchDoctorDayAppointments(doctorId, date),
    enabled: canFetch,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });

  const booked = filterBookedAppointments(query.data ?? [], excludeAppointmentId);

  return {
    ...query,
    bookedAppointments: booked,
  };
}
