import { readAttendanceRegister } from "@/features/attendance/query";
import { todayInKarachi } from "@/features/attendance/rules";
import { listLeaveRequests } from "@/features/leave/requests";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { buildToday } from "./model";
import { TodaySignedOut, TodayView } from "./view";

export const dynamic = "force-dynamic";

export default async function TodayScreen() {
  let actor: Awaited<ReturnType<typeof requireActor>> | null = null;
  try {
    actor = await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
  }

  if (!actor) {
    return <TodaySignedOut />;
  }

  const now = new Date();
  const register = await readAttendanceRegister(todayInKarachi(now));
  const requests = await listLeaveRequests();
  return <TodayView snapshot={buildToday({ register, requests, now })} />;
}
