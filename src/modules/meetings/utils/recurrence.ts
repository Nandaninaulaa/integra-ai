import { addDays, addMonths, addWeeks } from "date-fns";
export type Recurrence = "daily" | "weekly" | "biweekly" | "monthly";
export const isValidIanaTimezone = (timezone: string): boolean => {
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(); return true; } catch { return false; }
};
export const nextOccurrence = (date: Date, recurrence: Recurrence, monthlyDay = date.getUTCDate()): Date => {
  if (recurrence === "daily") return addDays(date, 1);
  if (recurrence === "weekly") return addWeeks(date, 1);
  if (recurrence === "biweekly") return addWeeks(date, 2);
  const next = addMonths(date, 1);
  next.setUTCDate(Math.min(monthlyDay, new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()));
  return next;
};
export const occurrenceKey = (date: Date): string => date.toISOString();
export const occurrencesBetween = (start: Date, recurrence: Recurrence, until: Date, limit = 366): Date[] => {
  const result: Date[] = []; let cursor = new Date(start);
  while (cursor <= until && result.length < limit) { result.push(new Date(cursor)); cursor = nextOccurrence(cursor, recurrence); }
  return result;
};
export const recurrenceToRRule = (recurrence: Recurrence): string => ({ daily: "FREQ=DAILY", weekly: "FREQ=WEEKLY", biweekly: "FREQ=WEEKLY;INTERVAL=2", monthly: "FREQ=MONTHLY" }[recurrence]);

const partsInZone = (date: Date, timezone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)])) as Record<string, number>;
};

/** Advances the calendar fields in an IANA zone, preserving wall-clock time over DST. */
export const nextOccurrenceInTimeZone = (date: Date, recurrence: Recurrence, timezone: string, monthlyDay?: number): Date => {
  const p = partsInZone(date, timezone);
  const wall = new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second));
  const nextWall = nextOccurrence(wall, recurrence, monthlyDay);
  let candidate = nextWall;
  for (let i = 0; i < 3; i += 1) {
    const actual = partsInZone(candidate, timezone);
    const actualWall = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    candidate = new Date(candidate.getTime() + (nextWall.getTime() - actualWall));
  }
  return candidate;
};
