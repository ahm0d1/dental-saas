"use client";

import AuthGate from "@/components/auth/AuthGate";
import { ModuleGate } from "@/components/auth/ModuleGate";
import { TenantStatusBanner } from "@/components/common/TenantStatusBanner";
import { WaitlistRequeuePrompt } from "@/features/waitlist/components/WaitlistRequeuePrompt";
import { WaitlistMatchesPrompt } from "@/features/waitlist/components/WaitlistMatchesPrompt";
import { useSidebar } from "@/context/SidebarContext";
import { useLocale } from "@/context/LocaleContext";
import AppHeader from "@/layout/AppHeader";
import AppSidebar from "@/layout/AppSidebar";
import Backdrop from "@/layout/Backdrop";
import React from "react";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();
  const { isRTL } = useLocale();
  // Dynamic class for main content margin based on sidebar state

  const mainContentMargin = isMobileOpen
    ? "ml-0"
    : isExpanded || isHovered
      ? isRTL ? "lg:mr-[270px]" : "lg:ml-[270px]"
      : isRTL ? "lg:mr-[90px]" : "lg:ml-[90px]";
  return (
    <AuthGate>
      <div className="min-h-screen xl:flex">
        {/* Sidebar and Backdrop */}
        <AppSidebar />
        <Backdrop />
        {/* Main Content Area */}
        <div
          className={`min-w-0 flex-1 transition-all duration-300 ease-in-out print:ml-0! print:mr-0! ${mainContentMargin}`}
        >
          {/* Tenant Inactive Status Banner */}
          <TenantStatusBanner />
          {/* Header */}
          <AppHeader />
          {/* Page Content */}
          <div className="mx-auto min-w-0 max-w-(--breakpoint-2xl) p-4 md:p-6">
            <ModuleGate>{children}</ModuleGate>
          </div>
        </div>
        {/* Asks whether a patient put back on the waitlist still needs an appointment */}
        <WaitlistRequeuePrompt />
        {/* Offers a freed slot to waiting patients; waits for the prompt above */}
        <WaitlistMatchesPrompt />
      </div>
    </AuthGate>
  );
}
