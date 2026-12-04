import type { Metadata } from "next";
import { PublicManage } from "@/features/booking/public/PublicManage";

export const metadata: Metadata = {
  title: "Manage booking",
  robots: { index: false, follow: false },
};

export default function ManagePage() {
  return <PublicManage />;
}
