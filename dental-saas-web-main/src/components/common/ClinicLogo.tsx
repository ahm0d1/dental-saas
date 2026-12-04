"use client";

import React from "react";
import Image from "next/image";
import { BRAND_LOGO_ICON_SRC, BRAND_LOGO_SRC, BRAND_NAME } from "@/constants/branding";
import { useClinicLogo } from "@/hooks/useClinicLogo";

interface ClinicLogoProps {
  variant?: "full" | "icon";
  className?: string;
  width?: number;
  height?: number;
  priority?: boolean;
}

export const ClinicLogo: React.FC<ClinicLogoProps> = ({
  variant = "full",
  className,
  width,
  height,
  priority = false,
}) => {
  const { logoUrl, hasCustomLogo, name } = useClinicLogo();
  const src = logoUrl || (variant === "icon" ? BRAND_LOGO_ICON_SRC : BRAND_LOGO_SRC);
  const logoAlt = name || BRAND_NAME;

  if (hasCustomLogo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={logoAlt}
        className={className}
        width={width}
        height={height}
      />
    );
  }

  return (
    <Image
      src={src}
      alt={logoAlt}
      width={width ?? (variant === "icon" ? 40 : 200)}
      height={height ?? (variant === "icon" ? 40 : 60)}
      priority={priority}
      className={className}
    />
  );
};
