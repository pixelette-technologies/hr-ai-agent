import type { Actor } from "@/shell/actor";
import { canCorrectAttendance } from "@/shell/actor";

export const ATTENDANCE_STATUSES = [
  "Present",
  "Late",
  "Early Departure",
  "Approved Leave",
  "Sick Leave (Verified)",
  "Sick Leave (Pending Medical Certificate)",
  "Casual Leave",
  "Absent / LWOP",
  "Unauthorized Absence",
  "Pending HR Review",
] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_SOURCES = ["SLACK", "ZOOM"] as const;

export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];

const KARACHI = "Asia/Karachi";

export class AttendanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AttendanceError";
  }
}

export function assertCanCorrectAttendance(actor: Actor): void {
  if (actor.role === "EMPLOYEE" || !canCorrectAttendance(actor)) {
    throw new AttendanceError("Attendance corrections are not allowed for this actor");
  }
}

export function isAttendanceStatus(value: string): value is AttendanceStatus {
  return (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

export function isAttendanceSource(value: string): value is AttendanceSource {
  return (ATTENDANCE_SOURCES as readonly string[]).includes(value);
}

export function parseWorkDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new AttendanceError("Date must be YYYY-MM-DD");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new AttendanceError("Date must be YYYY-MM-DD");
  }
  return value;
}

export function todayInKarachi(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: KARACHI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

export function formatKarachi(iso: string | null): string {
  if (!iso) {
    return "none";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "none";
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: KARACHI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")} ${read("hour")}:${read("minute")}`;
}

export function toDateTimeLocal(iso: string | null): string {
  const shown = formatKarachi(iso);
  return shown === "none" ? "" : shown.replace(" ", "T");
}

export function parseOptionalInstant(value: string | null): Date | null {
  if (value === null) {
    return null;
  }
  const local = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (local) {
    const date = new Date(
      `${local[1]}-${local[2]}-${local[3]}T${local[4]}:${local[5]}:00+05:00`,
    );
    if (Number.isNaN(date.getTime())) {
      throw new AttendanceError("Time is not valid");
    }
    return date;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AttendanceError("Time is not valid");
  }
  return date;
}

export function assertCheckOutNotBeforeCheckIn(
  checkIn: Date | null,
  checkOut: Date | null,
): void {
  if (checkIn && checkOut && checkOut.getTime() < checkIn.getTime()) {
    throw new AttendanceError("Check-out cannot be earlier than check-in");
  }
}

export function parseNetHours(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(value)) {
    throw new AttendanceError("Net hours must be between 0 and 24");
  }
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) {
    throw new AttendanceError("Net hours must be between 0 and 24");
  }
  return hours.toFixed(2);
}

export function parseAsciiText(value: string | null, label: string): string | null {
  if (value === null) {
    return null;
  }
  if (!/^[\x00-\x7F]*$/.test(value)) {
    throw new AttendanceError(`${label} must be ASCII`);
  }
  return value;
}

export function parseReason(value: string | null): string {
  if (!value) {
    throw new AttendanceError("Reason is required");
  }
  if (!/^[\x00-\x7F]*$/.test(value)) {
    throw new AttendanceError("Reason must be ASCII");
  }
  return value;
}

export function parseRecordId(value: string | null): string {
  if (!value || !/^[1-9]\d*$/.test(value)) {
    throw new AttendanceError("Attendance record was not found");
  }
  return value;
}

export function parseStatus(value: string | null): AttendanceStatus {
  if (!value || !isAttendanceStatus(value)) {
    throw new AttendanceError("Status is not allowed");
  }
  return value;
}

export function parseSource(value: string | null): AttendanceSource {
  if (!value || !isAttendanceSource(value)) {
    throw new AttendanceError("Source is not allowed");
  }
  return value;
}
