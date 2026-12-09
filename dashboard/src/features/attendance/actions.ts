"use server";

import { redirect } from "next/navigation";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { AttendanceError } from "./rules";
import { addAttendanceBreak, correctAttendance } from "./write";

function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function attendanceHref(
  date: string,
  extra?: { error?: string; notice?: string },
): string {
  const params = new URLSearchParams();
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    params.set("date", date);
  }
  if (extra?.error) {
    params.set("error", extra.error);
  }
  if (extra?.notice) {
    params.set("notice", extra.notice);
  }
  const query = params.toString();
  return query ? `/attendance?${query}` : "/attendance";
}

export async function correctAttendanceAction(formData: FormData): Promise<void> {
  const workDate = field(formData, "workDate") ?? "";
  let actor;
  try {
    actor = await requireActor();
  } catch (error) {
    if (error instanceof MissingSessionError) {
      redirect("/sign-in");
    }
    throw error;
  }

  try {
    const saved = await correctAttendance(actor, {
      recordId: field(formData, "recordId") ?? "",
      checkIn: field(formData, "checkIn"),
      checkOut: field(formData, "checkOut"),
      netHours: field(formData, "netHours"),
      source: field(formData, "source"),
      note: field(formData, "note"),
      status: field(formData, "status"),
      reason: field(formData, "reason"),
    });
    redirect(attendanceHref(saved.workDate, { notice: "saved" }));
  } catch (error) {
    if (error instanceof AttendanceError) {
      redirect(attendanceHref(workDate, { error: error.message }));
    }
    throw error;
  }
}

export async function addBreakAction(formData: FormData): Promise<void> {
  const workDate = field(formData, "workDate") ?? "";
  let actor;
  try {
    actor = await requireActor();
  } catch (error) {
    if (error instanceof MissingSessionError) {
      redirect("/sign-in");
    }
    throw error;
  }

  try {
    const saved = await addAttendanceBreak(actor, {
      recordId: field(formData, "recordId") ?? "",
      startedAt: field(formData, "startedAt"),
      endedAt: field(formData, "endedAt"),
      note: field(formData, "note"),
    });
    redirect(
      attendanceHref(saved.workDate, { notice: saved.inserted ? "break" : "break-exists" }),
    );
  } catch (error) {
    if (error instanceof AttendanceError) {
      redirect(attendanceHref(workDate, { error: error.message }));
    }
    throw error;
  }
}
