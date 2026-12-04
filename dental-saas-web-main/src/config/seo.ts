import type { Metadata } from "next";
import { BRAND_NAME } from "@/constants/branding";

export const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://smileos.org/";

export const SITE_DESCRIPTION = "smileos — Dental clinic management system | نظام إدارة عيادات الأسنان";

/** Shared link-preview defaults; pages that set `openGraph` spread this so they keep the image. */
export const DEFAULT_OPEN_GRAPH: NonNullable<Metadata["openGraph"]> = {
  type: "website",
  siteName: BRAND_NAME,
  locale: "ar_EG",
  alternateLocale: ["en_US"],
  images: [{ url: "/images/og-image.png", width: 1200, height: 630, alt: BRAND_NAME }],
};
