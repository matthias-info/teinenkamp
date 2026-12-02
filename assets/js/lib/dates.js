// Calendar helpers. All dates are local-time Date objects at midnight.

const DAY_MS = 864e5;

/** Returns a new date shifted by `days` calendar days. */
export const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Number of days from `from` to `to`, both included. */
export const daysInclusive = (from, to) => Math.round((to - from) / DAY_MS) + 1;

/** Number of days in the month of `date`. */
export const daysInMonth = date => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

/** Formats a date as "DD.MM.YYYY"; returns "" for null. */
export const formatDate = date =>
  date ? date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";

/** Parses "D.M.YYYY" / "DD.MM.YYYY". Returns null for anything that is not a real calendar date. */
export function parseDate(text) {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(text ?? "").trim());
  if (!match) return null;
  const [, day, month, year] = match.map(Number);
  const date = new Date(year, month - 1, day);
  return date.getDate() === day && date.getMonth() === month - 1 ? date : null;
}
