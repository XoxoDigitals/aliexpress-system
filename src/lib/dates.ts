// Order dates are plain calendar days ("2026-12-30"), stored as SQL dates and read back as UTC midnight.
const DAY_MS = 86_400_000;

/** The current day in Pakistan, where the business runs. */
export const todayKey = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

export const dayKey = (d: Date): string => d.toISOString().slice(0, 10);
export const dayDate = (key: string): Date => new Date(`${key}T00:00:00.000Z`);
export const addDays = (key: string, days: number): string => dayKey(new Date(dayDate(key).getTime() + days * DAY_MS));
/** Number of days from one day to another, counting both. */
export const daySpan = (from: string, to: string): number => Math.round((dayDate(to).getTime() - dayDate(from).getTime()) / DAY_MS) + 1;

export function isDayKey(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = dayDate(v);
  return !Number.isNaN(d.getTime()) && dayKey(d) === v;
}

/** First and last day of a "2026-12" month, or null when it is not a month. */
export function monthRange(month: string): { from: string; to: string } | null {
  const from = `${month}-01`;
  if (!/^\d{4}-\d{2}$/.test(month) || !isDayKey(from)) return null;
  const next = dayDate(from);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { from, to: addDays(dayKey(next), -1) };
}

const fmt = (key: string, options: Intl.DateTimeFormatOptions) => dayDate(key).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
export const fmtDay = (key: string): string => fmt(key, { year: "numeric", month: "short", day: "numeric" });
export const fmtDayShort = (key: string): string => fmt(key, { month: "short", day: "numeric" });
export const fmtMonth = (month: string): string => fmt(`${month}-01`, { year: "numeric", month: "long" });
export const fmtMonthShort = (month: string): string => fmt(`${month}-01`, { year: "2-digit", month: "short" });
