const pad = (n: number) => String(n).padStart(2, "0");

export function ageToDob(years: number, months = 0): string {
  const now = new Date();
  let y = now.getFullYear() - years;
  let m = now.getMonth() - months;
  while (m < 0) {
    m += 12;
    y--;
  }
  const lastDay = new Date(y, m + 1, 0).getDate();
  const d = Math.min(now.getDate(), lastDay);
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

export function dobToAge(dob: string): { years: number; months: number } {
  const [y, m, d] = dob.split("-").map(Number);
  const now = new Date();
  let totalMonths = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  if (now.getDate() < d) totalMonths--;
  return { years: Math.floor(totalMonths / 12), months: totalMonths % 12 };
}

export function todayLocalDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const lastDay = new Date(year, month, 0).getDate();
  return day <= lastDay;
}

export function dobFromParts(day: number, month: number, year: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseIsoDob(iso: string): { day: number; month: number; year: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  return { day, month, year };
}

export type BirthDateFieldError = "yearsRange" | "monthsRange" | "invalidDate" | "futureDate";

export function validateBirthDateIso(iso: string): {
  error?: BirthDateFieldError;
  warningAgeOver100?: boolean;
} {
  if (!iso.trim()) return {};
  const parts = parseIsoDob(iso);
  if (!parts) return { error: "invalidDate" };
  if (iso > todayLocalDateString()) return { error: "futureDate" };
  const { years } = dobToAge(iso);
  if (years > 120) return { error: "yearsRange" };
  return { warningAgeOver100: years > 100 };
}

export function validateAgeInputs(yearsStr: string, monthsStr: string): {
  error?: BirthDateFieldError;
  warningAgeOver100?: boolean;
} {
  if (yearsStr === "" && monthsStr === "") return {};
  const years = yearsStr === "" ? 0 : Number(yearsStr);
  const months = monthsStr === "" ? 0 : Number(monthsStr);
  if (Number.isNaN(years) || years < 0 || years > 120) return { error: "yearsRange" };
  if (Number.isNaN(months) || months < 0 || months > 11) return { error: "monthsRange" };
  const iso = ageToDob(years, months);
  if (iso > todayLocalDateString()) return { error: "futureDate" };
  return { warningAgeOver100: years > 100 };
}

export function birthYearFromIso(iso: string): number | null {
  const parts = parseIsoDob(iso);
  return parts?.year ?? null;
}
