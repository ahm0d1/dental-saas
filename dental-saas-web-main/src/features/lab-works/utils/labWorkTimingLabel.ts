import { LabWorkTiming } from "@/types";

type Translate = (key: string, fallback?: string) => string;

export function labWorkTimingLabel(timing: LabWorkTiming | null | undefined, t: Translate): string | null {
  if (!timing?.kind) return null;

  if (timing.kind === "overdue") return t("labWorks.badge.overdue", "Overdue");
  if (timing.kind === "due_today") return t("labWorks.badge.dueToday", "Due today");
  if (timing.kind === "on_time") return t("labWorks.badge.onTime", "On time");

  if (timing.kind === "due_in") {
    if (timing.days === 1) return t("labWorks.badge.dueInOne", "Due in 1 day");
    return t("labWorks.badge.dueIn", "Due in {days} days").replace("{days}", String(timing.days ?? 0));
  }

  if (timing.kind === "late") {
    if (timing.days === 1) return t("labWorks.badge.lateOne", "1 day late");
    return t("labWorks.badge.late", "{days} days late").replace("{days}", String(timing.days ?? 0));
  }

  return null;
}
