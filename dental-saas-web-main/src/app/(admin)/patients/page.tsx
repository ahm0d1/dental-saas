"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, Column, type SortDirection } from "@/components/common/DataTable";
import { PersonCell } from "@/components/common/PersonCell";
import { TableSearch, TableToolbar } from "@/components/common/TableToolbar";
import { TableIconButton } from "@/components/common/TableIconButton";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import Badge from "@/components/ui/badge/Badge";
import { RoleGate } from "@/components/auth/RoleGate";
import { useEnumLabels, useLocale, usePermissions, useTableFilters } from "@/hooks";
import { ApiError } from "@/lib/api";
import { PaginationMeta, Patient } from "@/types";
import { patientsApi } from "@/features/patients/api/patientsApi";
import { PatientDeleteModal } from "@/features/patients/components/PatientDeleteModal";
import { PatientImportDialog } from "@/features/patients/components/PatientImportDialog";
import { EyeIcon, PencilIcon, TrashBinIcon, PlusIcon, SearchIcon } from "@/icons";

function PatientsPageContent() {
  const { t } = useLocale();
  const { getLabel } = useEnumLabels();
  const { canDeletePatient } = usePermissions();
  const router = useRouter();

  const { filters, setFilter, setFilters } = useTableFilters({
    search: "",
    sort: "",
    direction: "",
    page: 1,
    per_page: 15,
  });
  const sortDirection: SortDirection = filters.direction === "desc" ? "desc" : "asc";

  // First click sorts ascending, the next click on the same column flips the direction.
  const handleSort = (sortKey: string) => {
    const direction = filters.sort === sortKey && sortDirection === "asc" ? "desc" : "asc";
    setFilters({ sort: sortKey, direction });
  };

  const [patients, setPatients] = useState<Patient[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  // Search input local state for smooth typing
  const [searchInput, setSearchInput] = useState(filters.search);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // Keep searchInput in sync if filters.search changes externally (e.g. Back button)
  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  // Debounce search input into URL query
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        setFilter("search", searchInput);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, setFilter]);

  const fetchPatients = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await patientsApi.getPatients({
        page: filters.page,
        per_page: filters.per_page,
        search: filters.search || undefined,
        sort: filters.sort || undefined,
        direction: filters.sort ? sortDirection : undefined,
      });
      setPatients(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg = err instanceof Error ? err.message : "Failed to load patients list";
        setErrorState({ message: msg });
      }
    } finally {
      setIsLoading(false);
    }
  }, [filters.page, filters.per_page, filters.search, filters.sort, sortDirection]);

  useEffect(() => {
    fetchPatients();
  }, [fetchPatients]);



  const handleOpenDetail = (patient: Patient) => {
    router.push(`/patients/${patient.id}`);
  };

  const handleOpenDelete = (patient: Patient) => {
    setSelectedPatient(patient);
    setIsDeleteOpen(true);
  };

  const columns: Column<Patient>[] = [
    {
      header: t("patients.fullName", "Full Name"),
      sortable: true,
      sortKey: "name",
      cell: (patient) => (
        <PersonCell
          name={patient.full_name}
          subtitle={patient.phone}
          onClick={() => handleOpenDetail(patient)}
        />
      ),
    },
    {
      header: t("patients.phone", "Phone"),
      cell: (patient) => (
        <span className="font-mono text-sm text-gray-500 dark:text-gray-400" dir="ltr">
          {patient.phone}
        </span>
      ),
    },
    {
      header: t("patients.age", "Age"),
      sortable: true,
      sortKey: "age",
      cell: (patient) => {
        const years = patient.age ?? patient.age_years;
        return (
          <span className="text-gray-600 dark:text-gray-400">
            {years == null ? "—" : t("patients.ageYearsValue", "{years} years").replace("{years}", String(years))}
          </span>
        );
      },
    },
    {
      header: t("patients.gender", "Gender"),
      cell: (patient) =>
        patient.gender ? (
          <Badge color="light">
            {getLabel("gender", patient.gender)}
          </Badge>
        ) : (
          <span className="text-gray-400">—</span>
        ),
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-start",
      cell: (patient) => (
        <div className="flex items-center justify-start gap-0.5">
          <TableIconButton
            onClick={() => handleOpenDetail(patient)}
            title={t("common.view", "View Patient Details")}
            aria-label={t("common.view", "View Patient Details")}
          >
            <EyeIcon className="w-5 h-5 fill-current" />
          </TableIconButton>

          <TableIconButton
            href={`/patients/${patient.id}/odontogram`}
            variant="primary"
            title={t("nav.odontogram", "Odontogram & Dental Chart")}
            aria-label={t("nav.odontogram", "Odontogram & Dental Chart")}
          >
            <span className="text-base leading-none select-none">🦷</span>
          </TableIconButton>

          <RoleGate permission="patient:edit">
            <TableIconButton
              href={`/patients/${patient.id}/edit`}
              title={t("common.edit", "Edit Patient")}
              aria-label={t("common.edit", "Edit Patient")}
            >
              <PencilIcon className="w-5 h-5 fill-current" />
            </TableIconButton>
          </RoleGate>

          {canDeletePatient && (
            <TableIconButton
              variant="danger"
              onClick={() => handleOpenDelete(patient)}
              title={t("common.delete", "Delete Patient")}
              aria-label={t("common.delete", "Delete Patient")}
            >
              <TrashBinIcon className="w-5 h-5 fill-current" />
            </TableIconButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("nav.patients", "Patients Directory")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("patients.subtitle", "Search, manage, and view dental patient records and histories.")}
          </p>
        </div>

        <RoleGate permission="patient:create">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {t("patients.importButton", "Import from Excel")}
            </button>
            <Link
              href="/patients/new"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 shadow-theme-xs transition-colors"
            >
              <PlusIcon className="w-3 h-3 fill-current shrink-0" />
              <span>{t("patients.registerButton", "Register New Patient")}</span>
            </Link>
          </div>
        </RoleGate>
      </div>

      {/* Error state with intelligent 403 / 422 / 500 handling */}
      {errorState && (
        <ErrorState
          message={errorState.message}
          statusCode={errorState.statusCode}
          onRetry={fetchPatients}
        />
      )}

      {/* Main Patients Data Table */}
      {!errorState && (
        <DataTable
          columns={columns}
          data={patients}
          meta={meta}
          isLoading={isLoading}
          sortColumn={filters.sort || null}
          sortDirection={sortDirection}
          onSort={handleSort}
          toolbar={
            <TableToolbar>
              <TableSearch
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput("");
                  setFilter("search", "");
                }}
                placeholder={t("patients.searchPlaceholder", "Search patient by name or phone...")}
                icon={<SearchIcon className="w-4 h-4 fill-current" />}
              />
            </TableToolbar>
          }
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(num) => setFilter("per_page", num)}
          emptyTitle={t("patients.emptyTitle", "No patients found")}
          emptyDescription={
            filters.search
              ? t("patients.emptySearchDescription", `No patients matching "${filters.search}". Try a different keyword.`)
              : t("patients.emptyDescription", "Register your first clinic patient to get started.")
          }
          emptyActionLabel={t("patients.registerButton", "Register New Patient")}
          onEmptyAction={() => router.push("/patients/new")}
        />
      )}

      {/* Delete Modal */}
      <PatientImportDialog
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImported={fetchPatients}
      />

      <PatientDeleteModal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        patient={selectedPatient}
        onSuccess={fetchPatients}
      />
    </div>
  );
}

export default function PatientsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={5} />
        </div>
      }
    >
      <PatientsPageContent />
    </Suspense>
  );
}
