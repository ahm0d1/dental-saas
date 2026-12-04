"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth, useLocale, usePermissions } from "@/hooks";
import { Appointment } from "@/types";
import { fetchDashboardOverview } from "@/features/dashboard/api/fetchDashboardOverview";
import { ApiError, apiEvents } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { ErrorState } from "@/components/common/ErrorState";
import { NavTabs } from "@/components/common/NavTabs";
import { intlLocale } from "@/lib/i18n/formatters";

import { DashboardMetrics } from "./DashboardMetrics";
import { QuickActionsBar } from "./QuickActionsBar";
import { TodayAppointmentsCard } from "./TodayAppointmentsCard";
import { InventoryAlertsCard } from "./InventoryAlertsCard";
import { LabWorksCounters } from "@/features/lab-works/components/LabWorksCounters";
import { WaitingPatientsWidget } from "./WaitingPatientsWidget";
import { UnresolvedVisitsCard } from "./UnresolvedVisitsCard";
import { OwnerFinancialAnalyticsTab } from "./OwnerFinancialAnalyticsTab";

// Modal imports for quick actions
import { AppointmentStatusModal } from "@/features/appointments/components/AppointmentStatusModal";
import { AppointmentDetailModal } from "@/features/appointments/components/AppointmentDetailModal";
import { AppointmentDeleteModal } from "@/features/appointments/components/AppointmentDeleteModal";
import { AppointmentFormModal } from "@/features/appointments/components/AppointmentFormModal";
import { buildScheduledAtIso } from "@/features/appointments/utils/localDayRange";

type DashboardTab = "overview" | "financial";

export const DentalDashboard: React.FC = () => {
  const { user } = useAuth();
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const { canViewInventoryAlerts, canViewDashboardFinancials } = usePermissions();

  const isDoctor = user?.role === "doctor";
  const isReceptionist = user?.role === "receptionist";
  const isOwner = user?.role === "owner";
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");

  useEffect(() => {
    if (!canViewDashboardFinancials && activeTab === "financial") {
      setActiveTab("overview");
    }
  }, [canViewDashboardFinancials, activeTab]);

  const overviewQueryKey = useMemo(
    () =>
      queryKeys.dashboard.overview({
        doctorId: isDoctor ? user?.id : undefined,
        canViewFinancials: canViewDashboardFinancials,
        canViewInventoryAlerts,
      }),
    [canViewDashboardFinancials, canViewInventoryAlerts, isDoctor, user?.id],
  );

  const {
    data: overview,
    isLoading,
    error: overviewError,
    refetch: refetchOverview,
  } = useQuery({
    queryKey: overviewQueryKey,
    queryFn: () =>
      fetchDashboardOverview({
        doctorId: user?.id,
        isDoctor,
        canViewDashboardFinancials,
        canViewInventoryAlerts,
      }),
    enabled: Boolean(user?.id),
    staleTime: 15_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    return apiEvents.onAppointmentsRefresh(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.unresolvedVisits.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.labWorks.all });
    });
  }, [queryClient]);

  const errorState = useMemo(() => {
    if (!overviewError) return null;
    if (overviewError instanceof ApiError) {
      return { message: overviewError.message, statusCode: overviewError.status };
    }
    const message =
      overviewError instanceof Error ? overviewError.message : "Failed to load dashboard data";
    return { message };
  }, [overviewError]);

  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString(intlLocale(locale), {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [locale]);

  const todayAppointments = overview?.todayAppointments ?? [];
  const totalPatients = overview?.totalPatients ?? null;
  const invoices = overview?.invoices ?? [];
  const totalInvoicedAllTime = overview?.totalInvoicedAllTime ?? null;
  const outstandingBalanceAllTime = overview?.outstandingBalanceAllTime ?? null;
  const lowStockItems = overview?.lowStockItems ?? [];
  const expiryAlertItems = overview?.expiryAlertItems ?? [];

  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createModalDoctorId, setCreateModalDoctorId] = useState<string | null>(null);
  const [createModalScheduledAt, setCreateModalScheduledAt] = useState<string | null>(null);

  const fetchDashboardData = () => {
    void refetchOverview();
  };

  const handleSelectAppointment = (appt: Appointment) => {
    setSelectedAppointment(appt);
    setIsDetailModalOpen(true);
  };

  const handleChangeStatus = (appt: Appointment) => {
    setSelectedAppointment(appt);
    setIsStatusModalOpen(true);
  };

  const handleScheduleSlot = (params: { doctorId: string; hour: number; date: string }) => {
    const time = `${String(params.hour).padStart(2, "0")}:00`;
    setSelectedAppointment(null);
    setCreateModalDoctorId(params.doctorId);
    setCreateModalScheduledAt(buildScheduledAtIso(params.date, time));
    setIsCreateModalOpen(true);
  };

  return (
    <div className="min-w-0 max-w-full space-y-5">
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-theme-xl font-semibold text-gray-900 dark:text-white">
              {t("dashboard.welcome", "Welcome back")}, {user?.name || "Staff"}
            </h1>
            {user?.tenant?.name && (
              <span className="inline-flex items-center rounded-lg border border-brand-100 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:border-brand-900/40 dark:bg-brand-950/60 dark:text-brand-300">
                {user.tenant.name}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {t(
              "dashboard.subtitle",
              "Real-time overview of clinic operations, appointments, and performance",
            )}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:justify-end">
          <p className="text-sm font-medium text-gray-600 dark:text-gray-300">{todayLabel}</p>
          <QuickActionsBar />
        </div>
      </div>

      {canViewDashboardFinancials && (
        <NavTabs
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as "overview" | "financial")}
          ariaLabel={t("dashboard.tabs.label", "Dashboard sections")}
          tabs={[
            { id: "overview", label: t("dashboard.tabs.overview", "Overview") },
            { id: "financial", label: t("dashboard.tabs.financial", "Financial Analytics") },
          ]}
        />
      )}

      {canViewDashboardFinancials && activeTab === "financial" ? (
        <OwnerFinancialAnalyticsTab />
      ) : (
        <>
          {errorState && (
            <ErrorState
              message={errorState.message}
              statusCode={errorState.statusCode}
              onRetry={fetchDashboardData}
            />
          )}

          <div className="space-y-3">
            <DashboardMetrics
              totalPatients={totalPatients}
              todayAppointments={todayAppointments}
              invoices={invoices}
              lowStockCount={canViewInventoryAlerts ? lowStockItems.length : 0}
              lowStockHref="/inventory?low_stock=true"
              enableLowStockMetric={canViewInventoryAlerts}
              showFinancialMetrics={canViewDashboardFinancials}
              showOutstandingBalanceTile={canViewDashboardFinancials}
              totalInvoicedAllTime={totalInvoicedAllTime}
              outstandingBalanceAllTime={outstandingBalanceAllTime}
              isLoading={isLoading}
            />
            <LabWorksCounters />
          </div>

          <div className="flex min-w-0 max-w-full flex-col gap-5 xl:flex-row xl:items-start">
            <div className="w-full min-w-0 flex-1 overflow-x-hidden xl:w-0 xl:basis-0">
              <TodayAppointmentsCard
                appointments={todayAppointments}
                isLoading={isLoading}
                onSelectAppointment={handleSelectAppointment}
                onChangeStatus={handleChangeStatus}
                onAppointmentUpdated={fetchDashboardData}
                onScheduleSlot={handleScheduleSlot}
              />
            </div>

            <aside className="relative z-10 w-full min-w-0 space-y-4 empty:hidden xl:w-80 xl:shrink-0">
              {isDoctor && <WaitingPatientsWidget />}
              {(isOwner || isReceptionist) && <UnresolvedVisitsCard />}
              {canViewInventoryAlerts && (
                <InventoryAlertsCard
                  lowStockItems={lowStockItems}
                  expiryAlertItems={expiryAlertItems}
                  isLoading={isLoading}
                />
              )}
            </aside>
          </div>
        </>
      )}

      <AppointmentStatusModal
        isOpen={isStatusModalOpen}
        onClose={() => {
          setIsStatusModalOpen(false);
          setSelectedAppointment(null);
        }}
        appointment={selectedAppointment}
        onSuccess={fetchDashboardData}
      />

      <AppointmentDetailModal
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false);
          setSelectedAppointment(null);
        }}
        appointmentId={selectedAppointment?.id || null}
        onAppointmentUpdated={fetchDashboardData}
        onChangeStatus={(appt) => {
          setIsDetailModalOpen(false);
          setSelectedAppointment(appt);
          setIsStatusModalOpen(true);
        }}
        onDelete={(appt) => {
          setIsDetailModalOpen(false);
          setSelectedAppointment(appt);
          setIsDeleteModalOpen(true);
        }}
      />

      <AppointmentDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setSelectedAppointment(null);
        }}
        appointment={selectedAppointment}
        onSuccess={fetchDashboardData}
      />

      <AppointmentFormModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          setCreateModalDoctorId(null);
          setCreateModalScheduledAt(null);
        }}
        initialDoctorId={createModalDoctorId}
        initialScheduledAt={createModalScheduledAt}
        onSuccess={fetchDashboardData}
      />
    </div>
  );
};
