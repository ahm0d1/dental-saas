import type { Metadata } from "next";
import { PlatformAdminApp } from "@/features/platform-admin/PlatformAdminApp";

export const metadata: Metadata = {
  title: "Platform Admin",
  description: "Platform administration for clinics, users, and access",
};

export default function PlatformAdminLayout({ children }: { children: React.ReactNode }) {
  return <PlatformAdminApp>{children}</PlatformAdminApp>;
}
