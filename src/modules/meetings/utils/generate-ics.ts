import {
  hasExplicitIsoTimezone,
  hasValidIsoCalendarDate,
} from "./meeting-schedule";
import { recurrenceToRRule, type Recurrence } from "./recurrence";

interface IcsMeeting {
  id: string;
  name: string;
  agenda?: string | null;
  scheduledAt: Date | string | null | undefined;
  recurrence?: Recurrence | null;
  recurrenceEndsAt?: Date | string | null;
  timezone?: string | null;
  excludedOccurrences?: Array<Date | string>;
  modifiedOccurrences?: Array<{ originalScheduledAt: Date | string; scheduledAt: Date | string; name?: string | null; agenda?: string | null }>;
}

interface GenerateIcsOptions {
  origin: string;
  now: Date;
}

const formatUtcDateTime = (date: Date): string | null => {
  const year = date.getUTCFullYear();
  if (!Number.isFinite(date.getTime()) || year < 1 || year > 9999) return null;

  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(year).padStart(4, "0")}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
};
const formatZoneDateTime = (date: Date, timezone: string): string => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}${get("month")}${get("day")}T${get("hour")}${get("minute")}${get("second")}`;
};
const offsetMinutes = (date: Date, timezone: string): number => {
  const value = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "longOffset" }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value ?? "GMT+00:00";
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(value);
  return match ? (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "+" ? 1 : -1) : 0;
};
const offsetText = (minutes: number): string => {
  const abs = Math.abs(minutes); return `${minutes < 0 ? "-" : "+"}${String(Math.floor(abs / 60)).padStart(2, "0")}${String(abs % 60).padStart(2, "0")}`;
};
const buildVtimezone = (timezone: string, around: Date): string[] => {
  const lines = ["BEGIN:VTIMEZONE", `TZID:${timezone}`, `X-LIC-LOCATION:${timezone}`];
  const start = around.getTime() - 370 * 86400000; let previous = offsetMinutes(new Date(start), timezone);
  for (let time = start; time <= around.getTime() + 370 * 86400000; time += 86400000) {
    const current = offsetMinutes(new Date(time), timezone);
    if (current !== previous) { const kind = current > previous ? "DAYLIGHT" : "STANDARD"; lines.push(`BEGIN:${kind}`, `DTSTART;TZID=${timezone}:${formatZoneDateTime(new Date(time), timezone)}`, `TZOFFSETFROM:${offsetText(previous)}`, `TZOFFSETTO:${offsetText(current)}`, `TZNAME:${kind}`, `END:${kind}`); }
    previous = current;
  }
  lines.push("END:VTIMEZONE"); return lines;
};

export const escapeIcsText = (value: string): string =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");

export const foldIcsLine = (line: string): string => {
  const encoder = new TextEncoder();
  let folded = "";
  let lineLength = 0;

  for (const character of line) {
    const characterLength = encoder.encode(character).length;
    if (lineLength + characterLength > 75) {
      folded += "\r\n ";
      lineLength = 1;
    }

    folded += character;
    lineLength += characterLength;
  }

  return folded;
};

export const generateIcs = (
  meeting: IcsMeeting,
  options: GenerateIcsOptions
): string | null => {
  if (!meeting.id.trim() || !meeting.name.trim()) return null;

  const scheduledAt =
    meeting.scheduledAt instanceof Date
      ? new Date(meeting.scheduledAt.getTime())
      : meeting.scheduledAt &&
          hasValidIsoCalendarDate(meeting.scheduledAt) &&
          hasExplicitIsoTimezone(meeting.scheduledAt)
        ? new Date(meeting.scheduledAt)
        : null;
  if (!scheduledAt || !Number.isFinite(scheduledAt.getTime())) return null;

  const dtStart = meeting.timezone ? formatZoneDateTime(scheduledAt, meeting.timezone) : formatUtcDateTime(scheduledAt);
  const endDate = new Date(scheduledAt.getTime() + 30 * 60 * 1000);
  if (!dtStart || !formatUtcDateTime(endDate)) return null;

  const dtStamp = formatUtcDateTime(options.now);
  if (!dtStamp) return null;

  let baseUrl: URL;
  try {
    baseUrl = new URL(options.origin);
  } catch {
    return null;
  }
  if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") return null;

  let encodedId: string;
  try {
    encodedId = encodeURIComponent(meeting.id);
  } catch {
    return null;
  }
  const joinUrl = new URL(`/call/${encodedId}`, baseUrl.origin).toString();
  const uid = `${encodedId}@${baseUrl.hostname}`;

  // Meetings have no planned duration field; exports use the selected 30-minute default.
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Integra AI//Scheduled Meeting//EN",
    "CALSCALE:GREGORIAN",
    ...(meeting.timezone ? buildVtimezone(meeting.timezone, scheduledAt) : []),
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    meeting.timezone ? `DTSTART;TZID=${meeting.timezone}:${dtStart}` : `DTSTART:${dtStart}`,
    "DURATION:PT30M",
    `SUMMARY:${escapeIcsText(meeting.name)}`,
    `DESCRIPTION:${escapeIcsText(meeting.agenda ?? "")}`,
    ...(meeting.recurrence
      ? [`RRULE:${recurrenceToRRule(meeting.recurrence)}${meeting.recurrenceEndsAt ? `;UNTIL=${formatUtcDateTime(new Date(meeting.recurrenceEndsAt)) ?? ""}` : ""}`]
      : []),
    ...(meeting.excludedOccurrences?.map((value) => meeting.timezone
      ? `EXDATE;TZID=${meeting.timezone}:${formatZoneDateTime(new Date(value), meeting.timezone)}`
      : `EXDATE:${formatUtcDateTime(new Date(value))}`) ?? []),
    `URL:${joinUrl}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  if (meeting.modifiedOccurrences?.length) {
    const calendarEnd = lines.lastIndexOf("END:VCALENDAR");
    for (const modified of meeting.modifiedOccurrences) {
      const original = new Date(modified.originalScheduledAt);
      const changed = new Date(modified.scheduledAt);
      lines.splice(calendarEnd, 0, "BEGIN:VEVENT", `UID:${uid}`, `RECURRENCE-ID${meeting.timezone ? `;TZID=${meeting.timezone}` : ""}:${meeting.timezone ? formatZoneDateTime(original, meeting.timezone) : formatUtcDateTime(original)}`, `DTSTAMP:${dtStamp}`, meeting.timezone ? `DTSTART;TZID=${meeting.timezone}:${formatZoneDateTime(changed, meeting.timezone)}` : `DTSTART:${formatUtcDateTime(changed)}`, "DURATION:PT30M", `SUMMARY:${escapeIcsText(modified.name ?? meeting.name)}`, `DESCRIPTION:${escapeIcsText(modified.agenda ?? meeting.agenda ?? "")}`, `URL:${joinUrl}`, "END:VEVENT");
    }
  }

  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
};
