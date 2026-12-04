"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { startOfWeek, endOfWeek } from "@/lib/dateUtils";
import { getDefaultBookingDateTime } from "../utils/calendarBookingDate";
import { Appointment, AppointmentStatus, PaginationMeta } from "@/types";
import { appointmentsApi } from "../api/appointmentsApi";
import { CalendarWeeklyGrid } from "./CalendarWeeklyGrid";
import { CalendarToolbar } from "./CalendarToolbar";
import { CalendarMonthlyGrid } from "./CalendarMonthlyGrid";
import { AppointmentDetailModal } from "./AppointmentDetailModal";
import { AppointmentStatusModal } from "./AppointmentStatusModal";
import { AppointmentFormModal } from "./AppointmentFormModal";
import { AppointmentDeleteModal } from "./AppointmentDeleteModal";
import { DataTable, Column } from "@/components/common/DataTable";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { ErrorState } from "@/components/common/ErrorState";
import Badge from "@/components/ui/badge/Badge";
import { RoleGate } from "@/components/auth/RoleGate";
import { useEnumLabels, useLocale } from "@/hooks";
import { formatAppointmentServiceLine } from "../utils/formatAppointmentServiceLine";
import { canEditAppointment } from "../utils/canEditAppointment";
import { ApiError, apiEvents } from "@/lib/api";
import { EyeIcon, PencilIcon, TrashBinIcon, PlusIcon } from "@/icons";

type CalendarTab = "weekly" | "monthly" | "list";

interface CalendarViewProps {
  initialTab?: CalendarTab;
}

export const CalendarView: React.FC<CalendarViewProps> = ({ initialTab = "weekly" }) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, formatDate, formatDateTime, formatCurrency, locale, isRTL } = useLocale();
  const { getLabel } = useEnumLabels();

  // Active view tab state (synced optionally with URL query param `tab` or `view`)
  const urlTab = searchParams.get("view") as CalendarTab | null;
  const [activeTab, setActiveTab] = useState<CalendarTab>(urlTab || initialTab);

  // Search query state
  const [searchQuery, setSearchQuery] = useState("");

  // Base date for calendar navigation (weekly / monthly / list)
  const [currentDate, setCurrentDate] = useState<Date>(new Date());

  // Appointments data
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);
  const requestIdRef = useRef(0);

  // Modals state
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [selectedSlotDate, setSelectedSlotDate] = useState<string | null>(null);
  const [initialDoctorId, setInitialDoctorId] = useState<string | null>(null);
  const [weeklyDoctorFilterId, setWeeklyDoctorFilterId] = useState<string>("all");

  const { fromMs, toMs } = useMemo(() => {
    let from: Date, to: Date;
    if (activeTab === "monthly") {
      from = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1, 0, 0, 0, 0);
      to = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0, 23, 59, 59, 999);
    } else {
      from = startOfWeek(currentDate);
      to = endOfWeek(currentDate);
    }
    return { fromMs: from.getTime(), toMs: to.getTime() };
  }, [activeTab, currentDate]);

  // Fetch appointments
  const fetchAppointments = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setErrorState(null);
    try {
      const dateFromIso = new Date(fromMs).toISOString();
      const dateToIso = new Date(toMs).toISOString();
      const perPageParam = activeTab === "list" ? perPage : 100;
      const pageParam = activeTab === "list" ? page : 1;

      const result = await appointmentsApi.getAppointments({
        page: pageParam,
        per_page: perPageParam,
        date_from: dateFromIso,
        date_to: dateToIso,
      });

      if (requestId !== requestIdRef.current) return;

      let combinedItems = result.items || [];
      if (activeTab !== "list" && result.meta?.last_page > 1) {
        const maxPages = Math.min(result.meta.last_page, 10);
        const additionalPages = [];
        for (let p = 2; p <= maxPages; p++) {
          additionalPages.push(
            appointmentsApi.getAppointments({
              page: p,
              per_page: perPageParam,
              date_from: dateFromIso,
              date_to: dateToIso,
            })
          );
        }
        const additionalResults = await Promise.all(additionalPages);

        if (requestId !== requestIdRef.current) return;

        combinedItems = [
          ...combinedItems,
          ...additionalResults.flatMap((r) => r.items || []),
        ];
      }

      setAppointments(combinedItems);
      setMeta(result.meta || null);
    } catch (err: unknown) {
      if (requestId !== requestIdRef.current) return;
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg = err instanceof Error ? err.message : t("appointments.loadFailed", "Failed to load appointments");
        setErrorState({ message: msg });
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [page, perPage, activeTab, fromMs, toMs]);

  useEffect(() => {
    fetchAppointments();
  }, [fetchAppointments]);

  // A booking made outside this screen (e.g. from the waitlist prompt) refreshes the calendar.
  useEffect(() => {
    return apiEvents.onAppointmentsRefresh(() => {
      void fetchAppointments();
    });
  }, [fetchAppointments]);

  // Tab change handler
  const handleTabChange = (tab: CalendarTab) => {
    setPage(1);
    setActiveTab(tab);
    const params = new URLSearchParams(window.location.search);
    params.set("view", tab);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  // Date navigation handlers
  const handlePrevDate = () => {
    setPage(1);
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (activeTab === "weekly") {
        d.setDate(d.getDate() - 7);
      } else if (activeTab === "monthly") {
        d.setMonth(d.getMonth() - 1);
      } else {
        d.setDate(d.getDate() - 7);
      }
      return d;
    });
  };

  const handleNextDate = () => {
    setPage(1);
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (activeTab === "weekly") {
        d.setDate(d.getDate() + 7);
      } else if (activeTab === "monthly") {
        d.setMonth(d.getMonth() + 1);
      } else {
        d.setDate(d.getDate() + 7);
      }
      return d;
    });
  };

  const handleToday = () => {
    setPage(1);
    setCurrentDate(new Date());
  };

  // Formatted date string for the datetime row
  const formattedDateRange = useMemo(() => {
    const monthDay: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
    const monthYear: Intl.DateTimeFormatOptions = { month: "short", year: "numeric" };
    const full: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };

    if (activeTab === "monthly") {
      return formatDate(currentDate, monthYear);
    }

    const weekStart = startOfWeek(currentDate);
    const weekEnd = endOfWeek(currentDate);

    if (weekStart.getFullYear() === weekEnd.getFullYear()) {
      const year = formatDate(weekStart, { year: "numeric" });
      if (weekStart.getMonth() === weekEnd.getMonth()) {
        return `${formatDate(weekStart, monthDay)} - ${formatDate(weekEnd, { day: "numeric" })}, ${year}`;
      }
      return `${formatDate(weekStart, monthDay)} - ${formatDate(weekEnd, monthDay)}, ${year}`;
    }
    return `${formatDate(weekStart, full)} - ${formatDate(weekEnd, full)}`;
  }, [currentDate, activeTab, formatDate]);

  // Modals helpers
  const handleOpenDetail = (appt: Appointment) => {
    setSelectedAppointment(appt);
    setIsDetailOpen(true);
  };

  const handleOpenEdit = (appt: Appointment) => {
    setSelectedAppointment(appt);
    setSelectedSlotDate(null);
    setInitialDoctorId(null);
    setIsFormOpen(true);
  };

  const resolveInitialDoctorIdForCreate = (): string | null => {
    if (activeTab === "weekly" && weeklyDoctorFilterId !== "all") {
      return weeklyDoctorFilterId;
    }
    return null;
  };

  const handleOpenStatus = (appt: Appointment) => {
    setSelectedAppointment(appt);
    setIsStatusOpen(true);
  };

  const handleOpenDelete = (appt: Appointment) => {
    setSelectedAppointment(appt);
    setIsDeleteOpen(true);
  };

  const handleSlotClick = (date: Date) => {
    setSelectedAppointment(null);
    setSelectedSlotDate(date.toISOString());
    setInitialDoctorId(resolveInitialDoctorIdForCreate());
    setIsFormOpen(true);
  };

  const handleOpenCreateAppointment = () => {
    setSelectedAppointment(null);
    setSelectedSlotDate(getDefaultBookingDateTime(currentDate).toISOString());
    setInitialDoctorId(resolveInitialDoctorIdForCreate());
    setIsFormOpen(true);
  };

  const getStatusBadgeColor = (status: AppointmentStatus) => {
    switch (status) {
      case "pending_confirmation":
        return "warning";
      case "scheduled":
        return "info";
      case "expired":
        return "light";
      case "in_progress":
        return "warning";
      case "completed":
        return "success";
      case "cancelled":
        return "error";
      case "no_show":
        return "warning";
      default:
        return "light";
    }
  };

  // List view columns
  const listColumns: Column<Appointment>[] = [
    {
      header: t("appointments.patient", "Patient"),
      cell: (appt) => (
        <button
          onClick={() => handleOpenDetail(appt)}
          className="font-semibold text-brand-600 dark:text-brand-400 hover:underline text-start"
        >
          {appt.patient?.name || appt.patient_id}
        </button>
      ),
    },
    {
      header: t("appointments.scheduledAt", "Date & Time"),
      cell: (appt) => formatDateTime(appt.scheduled_at),
    },
    {
      header: t("appointments.visitService", "Service"),
      cell: (appt) =>
        formatAppointmentServiceLine(appt, locale, formatCurrency) ||
        getLabel("appointmentType", appt.appointment_type || "consultation"),
    },
    {
      header: t("appointments.duration", "Duration"),
      cell: (appt) => `${appt.duration_minutes} ${t("common.mins", "mins")}`,
    },
    {
      header: t("appointments.assignedDoctor", "Doctor"),
      cell: (appt) => appt.doctor?.name || appt.doctor_id || "—",
    },
    {
      header: t("common.status", "Status"),
      cell: (appt) => (
        <div className="flex items-center gap-2">
          <Badge color={getStatusBadgeColor(appt.status)}>
            {getLabel("appointmentStatus", appt.status)}
          </Badge>
          <button
            onClick={() => handleOpenStatus(appt)}
            className="text-xs text-brand-500 hover:underline cursor-pointer dark:text-brand-400"
            title={t("appointments.changeStatus", "Change status")}
          >
            <PencilIcon className="w-5 h-5 fill-current text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300" />
          </button>
        </div>
      ),
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-start",
      cell: (appt) => (
        <div className="flex items-center justify-start gap-1.5">
          <button
            onClick={() => handleOpenDetail(appt)}
            className="p-2 text-gray-600 hover:text-brand-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-brand-400 dark:hover:bg-gray-800 rounded-lg transition-colors"
            title={t("common.view", "View Details")}
            aria-label={t("common.view", "View Details")}
          >
            <EyeIcon className="w-5 h-5 fill-current" />
          </button>

          {canEditAppointment(appt) && (
            <RoleGate permission="appointment:edit">
              <button
                onClick={() => handleOpenEdit(appt)}
                className="p-2 text-gray-600 hover:text-brand-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-brand-400 dark:hover:bg-gray-800 rounded-lg transition-colors"
                title={t("common.edit", "Edit Appointment")}
                aria-label={t("common.edit", "Edit Appointment")}
              >
                <PencilIcon className="w-5 h-5 fill-current" />
              </button>
            </RoleGate>
          )}

          <RoleGate permission="appointment:delete">
            <button
              onClick={() => handleOpenDelete(appt)}
              className="p-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
              title={t("common.delete", "Cancel / Delete")}
              aria-label={t("common.delete", "Cancel / Delete")}
            >
              <TrashBinIcon className="w-5 h-5 fill-current" />
            </button>
          </RoleGate>
        </div>
      ),
    },
  ];

  // Filtered appointments for List view search
  const filteredListAppointments = useMemo(() => {
    if (!searchQuery.trim()) return appointments;
    const q = searchQuery.toLowerCase().trim();
    return appointments.filter((appt) => {
      const patientName = appt.patient?.name?.toLowerCase() || "";
      const doctorName = appt.doctor?.name?.toLowerCase() || "";
      const notes = appt.notes?.toLowerCase() || "";
      return patientName.includes(q) || doctorName.includes(q) || notes.includes(q);
    });
  }, [appointments, searchQuery]);

  return (
    <div className="space-y-5">
      <CalendarToolbar
        title={t("appointments.calendar", "Calendar")}
        tabs={[
          { id: "list", label: t("appointments.list", "List") },
          { id: "monthly", label: t("appointments.monthly", "Monthly") },
          { id: "weekly", label: t("appointments.weekly", "Weekly") },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => handleTabChange(id as CalendarTab)}
        dateLabel={formattedDateRange}
        onPrevious={handlePrevDate}
        onNext={handleNextDate}
        onToday={handleToday}
        todayLabel={t("appointments.today", "Today")}
        previousLabel={t("appointments.previousDate", "Previous date")}
        nextLabel={t("appointments.nextDate", "Next date")}
        isRTL={isRTL}
        search={{
          value: searchQuery,
          onChange: setSearchQuery,
          placeholder: t("appointments.searchPlaceholder", "Search..."),
        }}
        trailing={
          <RoleGate permission="appointment:create">
            <button
              type="button"
              onClick={handleOpenCreateAppointment}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 shadow-theme-xs transition-colors shrink-0"
            >
              <PlusIcon className="w-3 h-3 fill-current shrink-0" />
              <span className="leading-none">{t("appointments.createButton", "Schedule Appointment")}</span>
            </button>
          </RoleGate>
        }
      />

      {/* Error state */}
      {errorState && (
        <ErrorState
          message={errorState.message}
          statusCode={errorState.statusCode}
          onRetry={fetchAppointments}
        />
      )}

      {/* Main View Content */}
      {!errorState && (
        <>
          {isLoading && appointments.length === 0 ? (
            <div className="p-8">
              <TableSkeleton rows={7} columns={6} />
            </div>
          ) : activeTab === "weekly" ? (
            /* Weekly Calendar View */
            <CalendarWeeklyGrid
              currentDate={currentDate}
              appointments={appointments}
              searchQuery={searchQuery}
              selectedDoctorId={weeklyDoctorFilterId}
              onSelectedDoctorIdChange={setWeeklyDoctorFilterId}
              onSelectAppointment={handleOpenDetail}
              onEditAppointment={handleOpenEdit}
              onSlotClick={handleSlotClick}
            />
          ) : activeTab === "monthly" ? (
            /* Monthly Calendar View */
            <CalendarMonthlyGrid
              currentDate={currentDate}
              appointments={appointments}
              searchQuery={searchQuery}
              onSelectAppointment={handleOpenDetail}
              onSlotClick={handleSlotClick}
            />
          ) : (
            /* Reserved Appointments List View */
            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 shadow-sm">
              <DataTable
                columns={listColumns}
                data={filteredListAppointments}
                meta={meta}
                isLoading={isLoading}
                onPageChange={(p) => setPage(p)}
                onPerPageChange={(num) => setPerPage(num)}
                emptyTitle={t("appointments.emptyTitle", "No appointments found")}
                emptyDescription={
                  searchQuery
                    ? t("appointments.emptyFilterDescription", "No appointments match your search criteria.")
                    : t("appointments.emptyDescription", "No appointments have been scheduled yet.")
                }
                emptyActionLabel={t("appointments.createButton", "Schedule Appointment")}
                onEmptyAction={handleOpenCreateAppointment}
              />
            </div>
          )}
        </>
      )}

      {/* Modals for Details, Status, Form, Delete */}
      <AppointmentDetailModal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        appointmentId={selectedAppointment?.id || null}
        onChangeStatus={(appt) => {
          setSelectedAppointment(appt);
          setIsDetailOpen(false);
          setIsStatusOpen(true);
        }}
        onDelete={(appt) => {
          setSelectedAppointment(appt);
          setIsDeleteOpen(true);
        }}
      />

      <AppointmentStatusModal
        isOpen={isStatusOpen}
        onClose={() => setIsStatusOpen(false)}
        appointment={selectedAppointment}
        onSuccess={fetchAppointments}
      />

      <AppointmentFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        appointment={selectedAppointment}
        initialScheduledAt={selectedSlotDate}
        initialDoctorId={initialDoctorId}
        onSuccess={fetchAppointments}
      />

      <AppointmentDeleteModal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        appointment={selectedAppointment}
        onSuccess={fetchAppointments}
      />
    </div>
  );
};
