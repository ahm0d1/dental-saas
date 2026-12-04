import ThemeTogglerTwo from "@/components/common/ThemeTogglerTwo";
import { LanguageSwitcher } from "@/components/common/LanguageSwitcher";
import PublicGate from "@/components/auth/PublicGate";
import AuthHeroBanner from "@/components/auth/AuthHeroBanner";
import React from "react";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PublicGate>
      <div className="relative p-6 bg-white z-1 dark:bg-gray-900 sm:p-0">
        <div className="relative flex lg:flex-row w-full min-h-screen justify-center flex-col dark:bg-gray-900 sm:p-0">
          {children}
          <AuthHeroBanner />
          <div className="fixed bottom-6 end-6 z-50 flex items-center gap-2.5">
            <LanguageSwitcher />
            <ThemeTogglerTwo />
          </div>
        </div>
      </div>
    </PublicGate>
  );
}
