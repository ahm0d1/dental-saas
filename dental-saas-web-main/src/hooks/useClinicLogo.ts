"use client";

import { resolveApiAssetUrl } from "@/lib/apiAssetUrl";
import { useTenant } from "./useTenant";

/** Width / height above this is a wide logo: show the image alone. */
const WIDE_LOGO_ASPECT_RATIO = 1.6;

/** At or below this, the full logo is square enough to reuse as the collapsed icon. */
const SQUARE_ICON_ASPECT_RATIO = 1.2;

function cacheBust(url: string | null, version?: string | null): string | null {
  if (!url) {
    return null;
  }
  if (!version) {
    return url;
  }
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}v=${encodeURIComponent(version)}`;
}

export function useClinicLogo() {
  const { tenant, tenantName } = useTenant();
  const logoUrl = cacheBust(resolveApiAssetUrl(tenant?.logo_url), tenant?.updated_at);
  const aspectRatio = tenant?.logo_aspect_ratio ?? null;
  const hasCustomLogo = Boolean(logoUrl);
  const iconUrl =
    hasCustomLogo && aspectRatio != null && aspectRatio <= SQUARE_ICON_ASPECT_RATIO ? logoUrl : null;

  return {
    logoUrl,
    iconUrl,
    isWide: aspectRatio != null && aspectRatio > WIDE_LOGO_ASPECT_RATIO,
    needsLightBg: Boolean(tenant?.logo_needs_light_bg),
    hasCustomLogo,
    name: tenantName,
  };
}
