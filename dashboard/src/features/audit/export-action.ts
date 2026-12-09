"use server";

import { MissingSessionError, requireActor } from "@/shell/actor";
import { exportAttendanceRegister, ExportError, type AttendanceExportFile } from "./export";

export type ExportActionResult =
  | ({ ok: true } & AttendanceExportFile)
  | { ok: false; error: string };

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function exportAttendanceAction(formData: FormData): Promise<ExportActionResult> {
  let actor;
  try {
    actor = await requireActor();
  } catch (error) {
    if (error instanceof MissingSessionError) {
      return { ok: false, error: "Sign in is required" };
    }
    throw error;
  }
  try {
    const file = await exportAttendanceRegister(actor.id, field(formData, "start"), field(formData, "end"));
    return { ok: true, filename: file.filename, csv: file.csv };
  } catch (error) {
    if (error instanceof ExportError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}
