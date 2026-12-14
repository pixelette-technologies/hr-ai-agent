import { ExportForm } from "@/features/audit/export-form";
import { canCorrectAttendance, MissingSessionError, requireActor } from "@/shell/actor";
import { addBreakAction } from "./actions";
import { readAttendanceRegister, type AttendanceRegister } from "./query";
import { AttendanceError, todayInKarachi } from "./rules";
import { AttendanceRegisterView } from "./view";

export const dynamic = "force-dynamic";

function ExportPanel() {
  return (
    <section className="card" id="attendance-export">
      <p className="muted">CSV from a start date through an end date.</p>
      <ExportForm />
    </section>
  );
}

function noticeText(notice: string | undefined): string | null {
  if (notice === "saved") {
    return "Correction saved.";
  }
  if (notice === "break") {
    return "Break stored.";
  }
  if (notice === "break-exists") {
    return "That break is already stored.";
  }
  return null;
}

export async function AttendanceScreen({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; error?: string; notice?: string }>;
}) {
  let actor;
  try {
    actor = await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
    actor = null;
  }

  if (!actor) {
    return (
      <main>
        <section className="card">
          <p>Sign in to read attendance.</p>
          <p>
            <a href="/sign-in">Sign in</a>
          </p>
        </section>
      </main>
    );
  }

  const params = await searchParams;
  const requested = params.date?.trim() || todayInKarachi();
  let register: AttendanceRegister;
  try {
    register = await readAttendanceRegister(requested);
  } catch (error) {
    if (!(error instanceof AttendanceError)) {
      throw error;
    }
    return (
      <main>
        <section className="card">
          <h2>Attendance</h2>
          <p className="alert" role="alert">
            {error.message}
          </p>
          <form action="/attendance" className="stack" method="get">
            <label>
              Date
              <input name="date" required type="date" />
            </label>
            <button type="submit">Show day</button>
          </form>
        </section>
        <ExportPanel />
      </main>
    );
  }

  return (
    <AttendanceRegisterView
      breakAction={addBreakAction}
      canCorrect={actor.role !== "EMPLOYEE" && canCorrectAttendance(actor)}
      error={params.error}
      exportForm={<ExportPanel />}
      notice={noticeText(params.notice)}
      register={register}
    />
  );
}

export default AttendanceScreen;
