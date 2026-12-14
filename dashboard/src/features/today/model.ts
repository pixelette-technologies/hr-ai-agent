import type { AttendanceRegister, AttendanceRegisterRow } from "@/features/attendance/query";
import type { LeaveRequest } from "@/features/leave/requests";

const KARACHI = "Asia/Karachi";

export type TodayNeed = {
  id: string;
  kind: "attendance" | "leave";
  employeeId: string;
  name: string;
  reason: string;
  detail: string | null;
  href: string;
};

export type TodaySnapshot = {
  workDate: string;
  needsYou: number;
  present: number;
  late: number;
  onLeave: number;
  recorded: number;
  activeHeadcount: number;
  items: TodayNeed[];
};

// 22:00 Asia/Karachi is included, matching the shift-end cutoff.
export function isKarachiAfter2200(now: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: KARACHI,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  let hour = read("hour");
  const minute = read("minute");
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return false;
  }
  if (hour === 24) {
    hour = 0;
  }
  return hour >= 22;
}

function attendanceReason(row: AttendanceRegisterRow, closed: boolean): string | null {
  if (
    row.status === "Pending HR Review" ||
    row.status === "Sick Leave (Pending Medical Certificate)"
  ) {
    return row.status;
  }
  if (closed && row.checkIn !== null && row.checkOut === null) {
    return "no checkout";
  }
  return null;
}

function leaveReason(request: LeaveRequest): string | null {
  if (request.status === "pending_hr") {
    return "pending_hr";
  }
  if (request.status === "pending_manager" && request.managerId === null) {
    return "pending_manager";
  }
  return null;
}

export function buildToday(input: {
  register: AttendanceRegister;
  requests: LeaveRequest[];
  now: Date;
}): TodaySnapshot {
  const closed = isKarachiAfter2200(input.now);
  const items: TodayNeed[] = [];

  for (const row of input.register.rows) {
    const reason = attendanceReason(row, closed);
    if (!reason) {
      continue;
    }
    items.push({
      id: `attendance:${row.id}`,
      kind: "attendance",
      employeeId: row.employeeId,
      name: row.employeeName,
      reason,
      detail: null,
      href: `/directory/${row.employeeId}`,
    });
  }

  for (const request of input.requests) {
    const reason = leaveReason(request);
    if (!reason) {
      continue;
    }
    items.push({
      id: `leave:${request.id}`,
      kind: "leave",
      employeeId: request.employeeId,
      name: request.employeeName,
      reason,
      detail: `${request.startsOn} to ${request.endsOn}`,
      href: "/leave",
    });
  }

  const counts = input.register.summary.counts;
  return {
    workDate: input.register.workDate,
    needsYou: items.length,
    present: counts.Present,
    late: counts.Late,
    onLeave:
      counts["Approved Leave"] +
      counts["Casual Leave"] +
      counts["Sick Leave (Verified)"] +
      counts["Sick Leave (Pending Medical Certificate)"],
    recorded: input.register.summary.recorded,
    activeHeadcount: input.register.activeHeadcount,
    items,
  };
}
