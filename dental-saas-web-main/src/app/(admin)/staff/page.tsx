"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { NavTabs } from "@/components/common/NavTabs";
import Badge from "@/components/ui/badge/Badge";
import { RoleGate } from "@/components/auth/RoleGate";
import { useCan, useLocale, useRole, useTableFilters, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { PaginationMeta, User } from "@/types";
import { staffApi } from "@/features/staff/api/staffApi";
import { StaffFormModal } from "@/features/staff/components/StaffFormModal";
import { RolePermissionsPanel } from "@/features/role-permissions/components/RolePermissionsPanel";
import { ClinicHoursEditor } from "@/features/clinic/hours/components/ClinicHoursEditor";
import {
  PencilIcon,
  PlusIcon,
  SearchIcon,
  CheckCircleIcon,
  CloseIcon,
  UserCircleIcon,
  ListIcon,
  TimeIcon,
} from "@/icons";
import { SelectMenu } from "@/components/form/SelectMenu";

type StaffTab = "members" | "permissions" | "hours";

function StaffPageContent() {
  const { t, formatDate } = useLocale();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isOwner } = useRole();
  const canCreateStaff = useCan("staff:create");
  const canEditStaff = useCan("staff:edit");
  const canToggleStaff = useCan("staff:toggleActive");

  const { filters, setFilter } = useTableFilters({
    search: "",
    role: "",
    is_active: "",
    page: 1,
    per_page: 15,
  });

  const [staffList, setStaffList] = useState<User[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{
    message: string;
    statusCode?: number;
  } | null>(null);

  // Search input local state for smooth debounced typing
  const [searchInput, setSearchInput] = useState(filters.search);

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<User | null>(null);
  const requestedTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<StaffTab>(() => {
    if (requestedTab === "permissions" || requestedTab === "hours") {
      return requestedTab;
    }
    return "members";
  });

  useEffect(() => {
    if (requestedTab === "booking") {
      router.replace("/booking-requests?tab=settings");
      return;
    }
    if (requestedTab === "permissions" || requestedTab === "hours") {
      setActiveTab(requestedTab);
      return;
    }
    if (requestedTab === null || requestedTab === "members") {
      setActiveTab("members");
    }
  }, [requestedTab, router]);

  const selectTab = (id: StaffTab) => {
    setActiveTab(id);
    const params = new URLSearchParams(searchParams.toString());
    if (id === "members") {
      params.delete("tab");
    } else {
      params.set("tab", id);
    }
    const query = params.toString();
    router.replace(query ? `/staff?${query}` : "/staff", { scroll: false });
  };

  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        setFilter("search", searchInput);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, setFilter]);

  const fetchStaff = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await staffApi.getStaff({
        page: filters.page,
        per_page: filters.per_page,
        search: filters.search || undefined,
        role: filters.role || undefined,
        is_active: filters.is_active ? filters.is_active === "true" : undefined,
      });
      setStaffList(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg =
          err instanceof Error ? err.message : "Failed to load staff list";
        setErrorState({ message: msg });
      }
    } finally {
      setIsLoading(false);
    }
  }, [filters.page, filters.per_page, filters.search, filters.role, filters.is_active]);

  useEffect(() => {
    if (isOwner) {
      fetchStaff();
    }
  }, [fetchStaff, isOwner]);

  const handleOpenCreate = () => {
    setSelectedStaff(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (user: User) => {
    setSelectedStaff(user);
    setIsFormOpen(true);
  };

  const handleToggleActive = async (user: User) => {
    try {
      await staffApi.toggleActive(user.id);
      toast.success(
        user.is_active
          ? t("staff.deactivatedSuccess", "Staff member deactivated successfully")
          : t("staff.activatedSuccess", "Staff member activated successfully")
      );
      fetchStaff();
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error(
          t("staff.toggleError", "Failed to update staff active status.")
        );
      }
    }
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "doctor":
        return (
          <Badge color="primary">
            {t("enums.role.doctor", "Doctor")}
          </Badge>
        );
      case "receptionist":
        return (
          <Badge color="info">
            {t("enums.role.receptionist", "Receptionist")}
          </Badge>
        );
      case "owner":
        return (
          <Badge color="warning">
            {t("enums.role.owner", "Clinic Owner")}
          </Badge>
        );
      default:
        return <Badge color="light">{role}</Badge>;
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("");
  };

  const columns: Column<User>[] = [
    {
      header: t("staff.name", "Staff Member"),
      cell: (user) => (
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-full bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400 font-semibold text-xs shrink-0">
            {getInitials(user.name) || <UserCircleIcon className="w-5 h-5 fill-current" />}
          </div>
          <div className="flex flex-col">
            <span className="font-semibold text-gray-900 dark:text-white">
              {user.name}
            </span>
            {user.phone && (
              <span className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                {user.phone}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      header: t("staff.email", "Email Address"),
      cell: (user) => (
        <span className="text-gray-600 dark:text-gray-400 text-sm font-mono">
          {user.email}
        </span>
      ),
    },
    {
      header: t("staff.role", "Staff Role"),
      cell: (user) => getRoleBadge(user.role),
    },
    {
      header: t("common.status", "Status"),
      cell: (user) => (
        <Badge color={user.is_active ? "success" : "error"}>
          {user.is_active
            ? t("common.active", "Active")
            : t("common.inactive", "Inactive")}
        </Badge>
      ),
    },
    {
      header: t("invoices.createdDate", "Joined Date"),
      cell: (user) => (
        <span className="text-gray-500 dark:text-gray-400 text-xs">
          {formatDate(user.created_at)}
        </span>
      ),
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-start",
      cell: (user) => (
        <div className="flex items-center justify-start gap-1.5">
          {/* Edit staff details */}
          {canEditStaff && (
          <button
            onClick={() => handleOpenEdit(user)}
            className="p-2 text-gray-600 rounded-md hover:bg-gray-100 hover:text-brand-500 dark:text-gray-400 transition-colors"
            title={t("staff.editTitle", "Edit Staff Member")}
            aria-label={t("staff.editTitle", "Edit Staff Member")}
          >
            <PencilIcon className="w-5 h-5 fill-current" />
          </button>
          )}

          {/* Toggle active / inactive (cannot toggle own account if owner) */}
          {canToggleStaff && (
          <button
            onClick={() => handleToggleActive(user)}
            className={`p-2 rounded-md transition-colors ${
              user.is_active
                ? "text-amber-600 hover:bg-amber-100 dark:text-amber-400"
                : "text-emerald-600 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400"
            }`}
            title={
              user.is_active
                ? t("staff.deactivate", "Deactivate Account")
                : t("staff.activate", "Activate Account")
            }
            aria-label={
              user.is_active
                ? t("staff.deactivate", "Deactivate Account")
                : t("staff.activate", "Activate Account")
            }
          >
            {user.is_active ? (
              <CloseIcon className="w-6 h-6 fill-current" />
            ) : (
              <CheckCircleIcon className="w-6 h-6 fill-current" />
            )}
          </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <RoleGate
      permission="staff:view"
      fallback={
        <ErrorState
          statusCode={403}
          title={t("staff.restrictedTitle", "Staff Access Restricted")}
          message={t(
            "staff.restrictedDescription",
            "Only clinic owners have permission to view and manage clinic staff members."
          )}
        />
      }
    >
      <div className="space-y-6">
        {/* Header & Add Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {t("staff.title", "Staff Management")}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t(
                "staff.subtitle",
                "Manage clinic staff members, roles, credentials, and access statuses."
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canCreateStaff && activeTab === "members" && (
              <button
                onClick={handleOpenCreate}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 shadow-theme-xs transition-colors"
              >
                <PlusIcon className="w-3 h-3 fill-current shrink-0" />
                <span>{t("staff.createButton", "Add Staff Member")}</span>
              </button>
            )}
          </div>
        </div>

        {isOwner && (
          <NavTabs
            activeId={activeTab}
            onChange={(id) => selectTab(id as StaffTab)}
            ariaLabel={t("staff.title", "Staff Management")}
            tabs={[
              {
                id: "members",
                label: t("nav.staff", "Staff"),
                icon: <UserCircleIcon className="w-6 h-6 fill-current" />,
              },
              {
                id: "permissions",
                label: t("nav.rolePermissions", "Role permissions"),
                icon: <ListIcon className="w-6 h-6 fill-current" />,
              },
              {
                id: "hours",
                label: t("nav.clinicHours", "Clinic Hours"),
                icon: <TimeIcon className="w-5 h-5 fill-current" />,
              },
            ]}
          />
        )}

        {activeTab === "permissions" && isOwner ? (
          <RolePermissionsPanel />
        ) : activeTab === "hours" && isOwner ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-6">
            <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
              {t("clinicHours.subtitle", "Set weekly opening hours for your clinic.")}
            </p>
            <ClinicHoursEditor />
          </div>
        ) : (
          <>
        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          {/* Search by name or email */}
          <div className="relative flex-1 max-w-md w-full">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t(
                "staff.searchPlaceholder",
                "Search staff by name or email..."
              )}
              className="w-full h-10 ltr:pl-10 ltr:pr-8 rtl:pr-10 rtl:pl-8 text-sm rounded-sm border border-gray-200 bg-gray-50 dark:bg-gray-800 dark:border-gray-700 text-gray-900 dark:text-white focus:border-brand-500 focus:outline-hidden"
            />
            <SearchIcon className="absolute ltr:left-3 rtl:right-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4 fill-current" />
            {searchInput && (
              <button
                onClick={() => {
                  setSearchInput("");
                  setFilter("search", "");
                }}
                aria-label={t("common.clearSearch", "Clear search")}
                className="absolute ltr:right-3 rtl:left-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                ✕
              </button>
            )}
          </div>

          {/* Filters: Role & Status */}
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            {/* Role Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="staff-role-filter" className="min-w-0 text-xs font-semibold text-gray-500 dark:text-gray-400">
                {t("staff.role", "Role")}:
              </label>
              <SelectMenu
                id="staff-role-filter"
                value={filters.role}
                onChange={(next) => setFilter("role", next)}
                className="h-10 w-auto text-xs"
                options={[
                  { value: "", label: t("staff.allRoles", "All Roles") },
                  { value: "doctor", label: t("staff.doctorOnly", "Doctors") },
                  { value: "receptionist", label: t("staff.receptionistOnly", "Receptionists") },
                ]}
              />
            </div>

            {/* Status Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="staff-status-filter" className="min-w-0 text-xs font-semibold text-gray-500 dark:text-gray-400">
                {t("common.status", "Status")}:
              </label>
              <SelectMenu
                id="staff-status-filter"
                value={filters.is_active}
                onChange={(next) => setFilter("is_active", next)}
                className="h-10 w-auto text-xs"
                options={[
                  { value: "", label: t("common.all", "All") },
                  { value: "true", label: t("common.activeOnly", "Active Only") },
                  { value: "false", label: t("common.inactiveOnly", "Inactive Only") },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Error State */}
        {errorState && (
          <ErrorState
            message={errorState.message}
            statusCode={errorState.statusCode}
            onRetry={fetchStaff}
          />
        )}

        {/* Data Table */}
        {!errorState && (
          <DataTable
            columns={columns}
            data={staffList}
            meta={meta}
            isLoading={isLoading}
            onPageChange={(page) => setFilter("page", page)}
            onPerPageChange={(num) => setFilter("per_page", num)}
            emptyTitle={t("staff.emptyTitle", "No staff members found")}
            emptyDescription={t(
              "staff.emptyDescription",
              "Start organizing your clinic team by adding doctors and receptionists."
            )}
            emptyActionLabel={t("staff.createButton", "Add Staff Member")}
            onEmptyAction={handleOpenCreate}
          />
        )}

        {/* Create / Edit Staff Form Modal */}
        <StaffFormModal
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          staffMember={selectedStaff}
          onSuccess={fetchStaff}
        />
          </>
        )}
      </div>
    </RoleGate>
  );
}

export default function StaffPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={6} />
        </div>
      }
    >
      <StaffPageContent />
    </Suspense>
  );
}
