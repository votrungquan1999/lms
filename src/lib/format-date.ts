const VIETNAM_DATE_PARTS = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

const VIETNAM_DAY_MONTH_PARTS = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const VIETNAM_TIME_PARTS = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  // h23, because hour12: false writes midnight as 24.
  hourCycle: "h23",
  timeZone: "Asia/Ho_Chi_Minh",
});

/**
 * Formats a moment as a calendar date in Vietnam time ("3 Sep 2026"). Fixed
 * zone, because the host runs in UTC and would show an evening-UTC event a day early.
 * @param date - The moment to show.
 */
export function formatVietnamDate(date: Date): string {
  const parts = VIETNAM_DATE_PARTS.formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  // en-GB spells September "Sept"; en-US parts give a stable "Sep" in day-month-year order.
  return `${part("day")} ${part("month")} ${part("year")}`;
}

/**
 * Formats a moment as a day and short month in Vietnam time ("22 Nov"), with
 * no year, for dates that are always recent.
 * @param date - The moment to show.
 */
export function formatVietnamDayMonth(date: Date): string {
  const parts = VIETNAM_DAY_MONTH_PARTS.formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("day")} ${part("month")}`;
}

/**
 * Formats a moment as a date and 24-hour time in Vietnam time
 * ("3 Sep 2026, 14:05"), the same on the server and in every browser.
 * @param date - The moment to show.
 */
export function formatVietnamDateTime(date: Date): string {
  const parts = VIETNAM_TIME_PARTS.formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${formatVietnamDate(date)}, ${part("hour")}:${part("minute")}`;
}
