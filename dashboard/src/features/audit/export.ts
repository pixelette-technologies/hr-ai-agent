import { readAttendanceRegister, type AttendanceRegister } from "@/features/attendance/query";
import { ATTENDANCE_STATUSES, AttendanceError, parseWorkDate } from "@/features/attendance/rules";
import { insertAudit } from "@/shell/audit";

export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportError";
  }
}

export type AttendanceExportFile = {
  filename: string;
  csv: string;
};

const COLUMNS = [
  "date",
  "employee",
  "check_in",
  "check_out",
  "net_hours",
  "source",
  "status",
  "note",
  "breaks",
  "recorded",
  "active_headcount",
  ...ATTENDANCE_STATUSES,
] as const;

function datesThrough(startInput: string, endInput: string): string[] {
  let start: string;
  let end: string;
  try {
    start = parseWorkDate(startInput.trim());
    end = parseWorkDate(endInput.trim());
  } catch (error) {
    if (error instanceof AttendanceError) {
      throw new ExportError(error.message);
    }
    throw error;
  }
  if (end < start) {
    throw new ExportError("End date is before the start date");
  }
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor.getTime() <= last.getTime()) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function csvField(value: string): string {
  let text = value;
  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function csvLine(values: readonly string[]): string {
  return values.map(csvField).join(",");
}

function breaksCell(register: AttendanceRegister["rows"][number]): string {
  return register.breaks
    .map((item) => {
      const ended = item.endedAt ?? "";
      const note = item.note ? ` (${item.note})` : "";
      return `${item.startedAt} to ${ended}${note}`;
    })
    .join("; ");
}

function registerLines(register: AttendanceRegister): string[] {
  const summary = ATTENDANCE_STATUSES.map((status) => String(register.summary.counts[status]));
  const tail = [String(register.summary.recorded), String(register.activeHeadcount), ...summary];
  if (register.rows.length === 0) {
    return [csvLine([register.workDate, "", "", "", "", "", "", "", "", ...tail])];
  }
  return register.rows.map((row) =>
    csvLine([
      register.workDate,
      row.employeeName,
      row.checkIn ?? "",
      row.checkOut ?? "",
      row.netHours ?? "",
      row.source,
      row.status,
      row.note ?? "",
      breaksCell(row),
      ...tail,
    ]),
  );
}

function toCsv(registers: readonly AttendanceRegister[]): string {
  const lines = [csvLine(COLUMNS), ...registers.flatMap(registerLines)];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function exportAttendanceRegister(
  actor: string,
  startInput: string,
  endInput: string,
): Promise<AttendanceExportFile> {
  if (!actor) {
    throw new ExportError("Sign in is required");
  }
  const dates = datesThrough(startInput, endInput);
  const registers: AttendanceRegister[] = [];
  for (const date of dates) {
    try {
      registers.push(await readAttendanceRegister(date));
    } catch (error) {
      if (error instanceof AttendanceError) {
        throw new ExportError(error.message);
      }
      throw error;
    }
  }
  const start = dates[0] ?? "";
  const end = dates[dates.length - 1] ?? "";
  const csv = toCsv(registers);
  await insertAudit(actor, "export", "attendance", `${start}/${end}`, `CSV ${start} through ${end}`);
  return {
    filename: `attendance-${start}-through-${end}.csv`,
    csv,
  };
}
