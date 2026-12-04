"use client";

import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TableSearch } from "@/components/common/TableToolbar";
import { useLocale } from "@/hooks";
import { SearchIcon } from "@/icons";
import { doctorsApi } from "@/features/doctors/api/doctorsApi";
import { queryKeys } from "@/lib/query/queryKeys";
import { WaitlistListStatus, WaitlistSort } from "../types";
import { DateInput } from "@/components/form/DateInput";
import { SelectMenu } from "@/components/form/SelectMenu";

interface WaitlistFiltersProps {
  status: WaitlistListStatus;
  doctorId: string;
  date: string;
  search: string;
  sort: WaitlistSort;
  onStatusChange: (status: WaitlistListStatus) => void;
  onDoctorChange: (doctorId: string) => void;
  onDateChange: (date: string) => void;
  onSearchChange: (search: string) => void;
  onSortChange: (sort: WaitlistSort) => void;
}

const selectClass =
  "h-10 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-xs text-gray-900 focus:outline-hidden dark:border-gray-700 dark:bg-gray-800 dark:text-white";

const STATUSES: WaitlistListStatus[] = ["waiting", "expired", "booked", "removed", "all"];

export function WaitlistFilters({
  status,
  doctorId,
  date,
  search,
  sort,
  onStatusChange,
  onDoctorChange,
  onDateChange,
  onSearchChange,
  onSortChange,
}: WaitlistFiltersProps) {
  const { t } = useLocale();
  const [searchInput, setSearchInput] = useState(search);

  const doctorsQuery = useQuery({
    queryKey: queryKeys.doctors.list(),
    queryFn: () => doctorsApi.getDoctors(),
  });

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== search) {
        onSearchChange(searchInput);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search, onSearchChange]);

  const statusLabel: Record<WaitlistListStatus, string> = {
    waiting: t("waitlist.statusWaiting", "Waiting"),
    expired: t("waitlist.statusExpired", "Expired"),
    booked: t("waitlist.statusBooked", "Booked"),
    removed: t("waitlist.statusRemoved", "Removed"),
    all: t("waitlist.statusAll", "All"),
  };

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[10rem_12rem_10rem_11rem_minmax(0,1fr)]">
      <SelectMenu
        aria-label={t("common.status", "Status")}
        value={status}
        onChange={(next) => onStatusChange(next as WaitlistListStatus)}
        options={STATUSES.map((value) => ({ value, label: statusLabel[value] }))}
      />

      <SelectMenu
        aria-label={t("waitlist.preferredDoctor", "Preferred doctor")}
        value={doctorId}
        onChange={onDoctorChange}
        options={[
          { value: "", label: t("waitlist.allDoctors", "All doctors") },
          ...(doctorsQuery.data ?? []).map((doctor) => ({ value: doctor.id, label: doctor.name })),
        ]}
      />

      <DateInput
        dir="ltr"
        className={selectClass}
        aria-label={t("waitlist.filterDate", "Waiting on")}
        title={t("waitlist.filterDate", "Waiting on")}
        value={date}
        onChange={onDateChange}
      />

      <SelectMenu
        aria-label={t("waitlist.sort", "Sort")}
        value={sort}
        onChange={(next) => onSortChange(next as WaitlistSort)}
        options={[
          { value: "oldest", label: t("waitlist.sortOldest", "Waiting longest") },
          { value: "date_from", label: t("waitlist.sortSoonest", "Soonest date") },
        ]}
      />

      <TableSearch
        value={searchInput}
        dir="auto"
        maxLength={255}
        onChange={setSearchInput}
        onClear={() => {
          setSearchInput("");
          onSearchChange("");
        }}
        placeholder={t("waitlist.searchPlaceholder", "Search by name or phone")}
        icon={<SearchIcon className="h-4 w-4 fill-current" />}
      />
    </div>
  );
}
