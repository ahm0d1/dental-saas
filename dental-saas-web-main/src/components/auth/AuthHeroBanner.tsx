"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useLocale } from "@/context/LocaleContext";

export default function AuthHeroBanner() {
  const { t } = useLocale();

  return (
    <div className="lg:w-1/2 w-full h-full min-h-screen bg-brand-600 dark:bg-brand-950 lg:grid items-center hidden">
      <div className="relative items-center justify-center flex z-1">
        <div className="flex flex-col items-center max-w-sm px-6 text-center">
          <h3 className="text-4xl font-bold text-white mb-2">
            {t("auth.bannerTitle", "Dental Clinic Management System")}
          </h3>
          <p className="text-lg text-blue-light-100 dark:text-white/70">
            {t(
              "auth.bannerSubtitle",
              "Comprehensive practice management for modern dental clinics and practices."
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
