"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { useAuth } from "@/context/AuthContext";
import { useLocale } from "@/context/LocaleContext";
import { UserIcon } from "@/icons";

export default function UserDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const { user, logout } = useAuth();
  const { t, isRTL } = useLocale();

  function toggleDropdown(e: React.MouseEvent<HTMLButtonElement, MouseEvent>) {
    e.stopPropagation();
    setIsOpen((prev) => !prev);
  }

  function closeDropdown() {
    setIsOpen(false);
  }

  const handleSignOut = async (e: React.MouseEvent) => {
    e.preventDefault();
    closeDropdown();
    await logout();
  };

  const displayName = user?.name || "Staff Member";
  const displayEmail = user?.email || "staff@clinic.com";
  const displayRole = user?.role ? user.role.toUpperCase() : "STAFF";

  return (
    <div className="relative">
      <button
        onClick={toggleDropdown}
        className="flex items-center text-gray-700 dark:text-gray-400 dropdown-toggle"
        aria-label={t("common.userProfileMenu", "User profile menu")}
      >
        {user?.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.avatar_url}
            alt=""
            className="me-3 h-10 w-10 shrink-0 rounded-full border border-gray-200 object-cover shadow-sm dark:border-gray-700"
          />
        ) : (
          <span className="flex items-center justify-center me-3 font-semibold text-white bg-brand-500 rounded-full h-10 w-10 text-theme-sm shadow-sm">
            {displayName.charAt(0).toUpperCase()}
          </span>
        )}

        <div className="hidden text-start lg:block me-2">
          <span className="block font-medium text-theme-sm text-gray-800 dark:text-white/90">
            {displayName}
          </span>
          <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
            {displayRole}
          </span>
        </div>

        <svg
          className={`stroke-gray-500 dark:stroke-gray-400 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
          width="18"
          height="20"
          viewBox="0 0 18 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M4.3125 8.65625L9 13.3437L13.6875 8.65625"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <Dropdown
        isOpen={isOpen}
        onClose={closeDropdown}
        className={`absolute ${isRTL ? "left-0" : "right-0"} mt-[17px] flex w-[260px] flex-col rounded-sm border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900 z-50`}
      >
        <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800">
          <span className="block font-medium text-gray-800 text-theme-sm dark:text-white/90">
            {displayName}
          </span>
          <span className="mt-0.5 block text-theme-xs text-gray-500 dark:text-gray-400 truncate">
            {displayEmail}
          </span>
          {user?.tenant?.name && (
            <span className="mt-1.5 inline-block text-[11px] font-medium uppercase tracking-wider text-brand-600 bg-brand-50 dark:bg-brand-950/50 dark:text-brand-400 px-2 py-0.5 rounded">
              {user.tenant.name}
            </span>
          )}
        </div>

        <div className="py-1 border-b border-gray-100 dark:border-gray-800">
          <Link
            href="/profile"
            onClick={closeDropdown}
            className="flex items-center gap-3 px-3 py-2.5 font-medium text-gray-700 rounded-lg group text-theme-sm hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 transition-colors w-full text-start"
          >
            <UserIcon className="w-5 h-5 fill-current text-gray-400 group-hover:text-gray-600 dark:text-gray-400 dark:group-hover:text-gray-200" />
            <span>{t("profile.editProfile", "Edit Profile")}</span>
          </Link>
        </div>

        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 px-3 py-2.5 mt-2 font-medium text-error-600 rounded-lg group text-theme-sm hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-950/30 transition-colors w-full text-start"
        >
          <svg
            className="w-5 h-5 fill-current"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M15.1007 19.247C14.6865 19.247 14.3507 18.9112 14.3507 18.497L14.3507 14.245H12.8507V18.497C12.8507 19.7396 13.8581 20.747 15.1007 20.747H18.5007C19.7434 20.747 20.7507 19.7396 20.7507 18.497L20.7507 5.49609C20.7507 4.25345 19.7433 3.24609 18.5007 3.24609H15.1007C13.8581 3.24609 12.8507 4.25345 12.8507 5.49609V9.74501L14.3507 9.74501V5.49609C14.3507 5.08188 14.6865 4.74609 15.1007 4.74609L18.5007 4.74609C18.9149 4.74609 19.2507 5.08188 19.2507 5.49609L19.2507 18.497C19.2507 18.9112 18.9149 19.247 18.5007 19.247H15.1007ZM3.25073 11.9984C3.25073 12.2144 3.34204 12.4091 3.48817 12.546L8.09483 17.1556C8.38763 17.4485 8.86251 17.4487 9.15549 17.1559C9.44848 16.8631 9.44863 16.3882 9.15583 16.0952L5.81116 12.7484L16.0007 12.7484C16.4149 12.7484 16.7507 12.4127 16.7507 11.9984C16.7507 11.5842 16.4149 11.2484 16.0007 11.2484L5.81528 11.2484L9.15585 7.90554C9.44864 7.61255 9.44847 7.13767 9.15547 6.84488C8.86248 6.55209 8.3876 6.55226 8.09481 6.84525L3.52309 11.4202C3.35673 11.5577 3.25073 11.7657 3.25073 11.9984Z"
              fill="currentColor"
            />
          </svg>
          {t("auth.logout", "Sign out")}
        </button>
      </Dropdown>
    </div>
  );
}
