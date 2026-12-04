"use client";

import React from "react";
import Badge from "@/components/ui/badge/Badge";
import { useLocale } from "@/hooks";
import { RefundType } from "@/types";

export const RefundTypeBadge: React.FC<{ type?: RefundType | null }> = ({ type }) => {
  const { t } = useLocale();
  const isFull = type === "full";

  return (
    <Badge color={isFull ? "error" : "warning"} size="sm">
      {isFull
        ? t("refunds.fullyRefunded", "Fully refunded")
        : t("refunds.partiallyRefunded", "Partially refunded")}
    </Badge>
  );
};
