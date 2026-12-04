"use client";

import React from "react";
import Badge from "@/components/ui/badge/Badge";
import { useLocale } from "@/hooks";
import { LabWorkTiming } from "@/types";
import { labWorkTimingLabel } from "../utils/labWorkTimingLabel";

const colorFor = {
  overdue: "error",
  due_today: "warning",
  due_in: "info",
  on_time: "success",
  late: "error",
} as const;

export function LabWorkTimingBadge({ timing }: { timing: LabWorkTiming | null | undefined }) {
  const { t } = useLocale();
  const label = labWorkTimingLabel(timing, t);
  if (!label || !timing?.kind) return null;

  return (
    <Badge color={colorFor[timing.kind]} size="sm">
      {label}
    </Badge>
  );
}
