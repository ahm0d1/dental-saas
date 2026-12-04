import type { Metadata } from "next";
import React from "react";
import { DentalDashboard } from "@/features/dashboard";

export const metadata: Metadata = {
  robots: { index: true, follow: false },
};

export default function DashboardPage() {
  return <DentalDashboard />;
}
