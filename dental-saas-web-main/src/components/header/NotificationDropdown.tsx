"use client";

import Link from "next/link";
import React, { useState } from "react";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { useCan, useModuleEnabled, useRole } from "@/hooks";
import { useLocale } from "@/context/LocaleContext";
import { markBookingAlertsRead, useBookingAlerts } from "@/features/booking/useBookingAlerts";

export default function NotificationDropdown() {
  const { t, formatDateTime } = useLocale();
  const { isOwner } = useRole();
  const canView = useCan("appointment:view");
  // Booking alerts come from the booking portal, so a clinic without it has none to fetch.
  const portalOn = useModuleEnabled("online_booking");
  const alerts = useBookingAlerts(canView && portalOn);
  const [isOpen, setIsOpen] = useState(false);
  const unread = alerts?.unread ?? 0;

  if (!canView) return null;

  const open = () => {
    setIsOpen((current) => !current);
    if (!isOpen && unread > 0) void markBookingAlertsRead();
  };

  const sentence = (type: string, name: string) => {
    if (type === "whatsapp.disconnected") {
      return t(
        "notifications.whatsappDisconnected",
        "Clinic WhatsApp is disconnected. Reconnect it so reminders keep going."
      );
    }
    const key = type === "booking.reschedule" ? "notifications.reschedule" : "notifications.booking";
    const fallback = type === "booking.reschedule"
      ? "{name} asked to change a booking"
      : "{name} asked for an online booking";
    return t(key, fallback).replace("{name}", name || t("notifications.someone", "A patient"));
  };

  return (
    <div className="relative">
      <button
        type="button"
        className="dropdown-toggle relative flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
        onClick={open}
        aria-label={t("notifications.title", "Notifications")}
      >
        {unread > 0 ? (
          <span className="absolute end-1 top-1 z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-400 px-1 text-[10px] font-bold leading-none text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
        <svg className="fill-current" width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M10.75 2.29248C10.75 1.87827 10.4143 1.54248 10 1.54248C9.58583 1.54248 9.25004 1.87827 9.25004 2.29248V2.83613C6.08266 3.20733 3.62504 5.9004 3.62504 9.16748V14.4591H3.33337C2.91916 14.4591 2.58337 14.7949 2.58337 15.2091C2.58337 15.6234 2.91916 15.9591 3.33337 15.9591H4.37504H15.625H16.6667C17.0809 15.9591 17.4167 15.6234 17.4167 15.2091C17.4167 14.7949 17.0809 14.4591 16.6667 14.4591H16.375V9.16748C16.375 5.9004 13.9174 3.20733 10.75 2.83613V2.29248ZM14.875 14.4591V9.16748C14.875 6.47509 12.6924 4.29248 10 4.29248C7.30765 4.29248 5.12504 6.47509 5.12504 9.16748V14.4591H14.875ZM8.00004 17.7085C8.00004 18.1228 8.33583 18.4585 8.75004 18.4585H11.25C11.6643 18.4585 12 18.1228 12 17.7085C12 17.2943 11.6643 16.9585 11.25 16.9585H8.75004C8.33583 16.9585 8.00004 17.2943 8.00004 17.7085Z"
            fill="currentColor"
          />
        </svg>
      </button>
      <Dropdown
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        className="absolute end-0 mt-3 flex max-h-[420px] w-[320px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
      >
        <div className="mb-2 flex items-center justify-between border-b border-gray-100 pb-2 dark:border-gray-800">
          <h5 className="text-sm font-semibold text-gray-800 dark:text-gray-200">
            {t("notifications.title", "Notifications")}
          </h5>
          <button type="button" onClick={() => setIsOpen(false)} className="dropdown-toggle text-sm text-gray-400 hover:text-gray-700">
            {t("common.close", "Close")}
          </button>
        </div>
        <ul className="flex flex-col overflow-y-auto">
          {(alerts?.items.length ?? 0) === 0 ? (
            <li className="px-2 py-6 text-center text-sm text-gray-500">
              {t("notifications.empty", "No notifications yet.")}
            </li>
          ) : (
            alerts?.items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.type === "whatsapp.disconnected" && isOwner ? "/whatsapp" : "/booking-requests"}
                  onClick={() => setIsOpen(false)}
                  className="block rounded-xl px-2 py-2.5 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <span className="block text-sm text-gray-800 dark:text-gray-100">
                    {sentence(item.type, item.body)}
                  </span>
                  <span className="mt-0.5 block text-xs text-gray-400">
                    {item.created_at ? formatDateTime(item.created_at) : ""}
                  </span>
                </Link>
              </li>
            ))
          )}
        </ul>
        <Link
          href="/booking-requests"
          onClick={() => setIsOpen(false)}
          className="mt-2 block rounded-lg border border-gray-200 px-3 py-2 text-center text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          {t("notifications.viewAll", "Open booking requests")}
        </Link>
      </Dropdown>
    </div>
  );
}
