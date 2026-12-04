import { formatTimeAmPm } from "@/lib/dateUtils";

/** Wall-clock date and time in a named timezone, as YYYY-MM-DD and HH:mm. */
export function clinicDateAndTimeFromIso(
  iso: string,
  timeZone: string
): { date: string; time: string } | null {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant);

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const hour = read("hour") === "24" ? "00" : read("hour");

  return {
    date: `${read("year")}-${read("month")}-${read("day")}`,
    time: `${hour}:${read("minute")}`,
  };
}

/** Clinic wall-clock time for display ("02:30 PM" / "02:30 م"); "" when the instant is invalid. */
export function clinicTimeLabel(iso: string, timeZone: string, isArabic: boolean): string {
  const time = clinicDateAndTimeFromIso(iso, timeZone)?.time;
  return time ? formatTimeAmPm(time, isArabic) : "";
}

/** ISO instant for a clinic wall-clock date and time. */
export function clinicDateTimeToIso(date: string, time: string, timeZone: string): string {
  const [year, month, day] = date.split("-").map((part) => Number(part));
  const [hour, minute] = time.slice(0, 5).split(":").map((part) => Number(part));
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcGuess));

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  const tzHour = read("hour") === 24 ? 0 : read("hour");
  const zonedAsUtc = Date.UTC(
    read("year"),
    read("month") - 1,
    read("day"),
    tzHour,
    read("minute"),
    read("second")
  );

  return new Date(utcGuess - (zonedAsUtc - utcGuess)).toISOString();
}

/** Whether a clinic wall-clock date and time is still ahead of now. */
export function clinicSlotIsInFuture(
  date: string,
  time: string,
  timeZone: string,
  now: Date = new Date()
): boolean {
  return new Date(clinicDateTimeToIso(date, time, timeZone)).getTime() > now.getTime();
}
