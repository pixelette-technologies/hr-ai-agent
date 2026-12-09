import type { AttendanceRegister } from "./query";
import {
  ATTENDANCE_SOURCES,
  ATTENDANCE_STATUSES,
  formatKarachi,
  toDateTimeLocal,
} from "./rules";

type FormAction = (formData: FormData) => void | Promise<void>;

export function AttendanceRegisterView({
  register,
  canCorrect,
  error,
  notice,
  correctAction,
  breakAction,
}: {
  register: AttendanceRegister;
  canCorrect: boolean;
  error?: string;
  notice?: string | null;
  correctAction: FormAction;
  breakAction: FormAction;
}) {
  return (
    <main>
      <section className="card">
        <h2>Attendance</h2>
        <form action="/attendance" className="stack" method="get">
          <label>
            Date
            <input defaultValue={register.workDate} name="date" required type="date" />
          </label>
          <button type="submit">Show day</button>
        </form>
      </section>
      {error ? (
        <section className="card">
          <p className="alert" role="alert">
            {error.slice(0, 300)}
          </p>
        </section>
      ) : null}
      {notice ? (
        <section className="card">
          <p className="ok">{notice}</p>
        </section>
      ) : null}
      <section className="card" id="attendance-summary">
        <h2>Day summary</h2>
        <p>{register.workDate}</p>
        <ul className="plain">
          {ATTENDANCE_STATUSES.map((status) => (
            <li key={status}>
              {status}: {register.summary.counts[status]}
            </li>
          ))}
        </ul>
        <p>Recorded: {register.summary.recorded}</p>
        <p>Active headcount: {register.activeHeadcount}</p>
      </section>
      {register.rows.length === 0 ? (
        <section className="card">
          <p>No attendance rows for this date.</p>
        </section>
      ) : (
        register.rows.map((row) => (
          <section className="card" id={`attendance-${row.id}`} key={row.id}>
            <h2>{row.employeeName}</h2>
            {row.status === "Pending HR Review" ? <p>Pending HR review.</p> : null}
            <p>
              Check-in {formatKarachi(row.checkIn)}
              <br />
              Check-out {formatKarachi(row.checkOut)}
              <br />
              Net hours {row.netHours ?? "none"}
              <br />
              Source {row.source}
              <br />
              Note {row.note ?? "none"}
              <br />
              Status {row.status}
            </p>
            {row.breaks.length === 0 ? (
              <p className="muted">No breaks</p>
            ) : (
              <ul className="plain">
                {row.breaks.map((item) => (
                  <li key={item.id}>
                    {formatKarachi(item.startedAt)} to {formatKarachi(item.endedAt)}
                    {item.note ? ` (${item.note})` : ""}
                  </li>
                ))}
              </ul>
            )}
            {canCorrect ? (
              <>
                <form action={correctAction} className="stack">
                  <input name="recordId" type="hidden" value={row.id} />
                  <input name="workDate" type="hidden" value={register.workDate} />
                  <label>
                    Check-in
                    <input
                      defaultValue={toDateTimeLocal(row.checkIn)}
                      name="checkIn"
                      type="datetime-local"
                    />
                  </label>
                  <label>
                    Check-out
                    <input
                      defaultValue={toDateTimeLocal(row.checkOut)}
                      name="checkOut"
                      type="datetime-local"
                    />
                  </label>
                  <label>
                    Net hours
                    <input defaultValue={row.netHours ?? ""} inputMode="decimal" name="netHours" />
                  </label>
                  <label>
                    Source
                    <select defaultValue={row.source} name="source">
                      {ATTENDANCE_SOURCES.map((source) => (
                        <option key={source} value={source}>
                          {source}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Note
                    <input defaultValue={row.note ?? ""} name="note" />
                  </label>
                  <label>
                    Status
                    <select defaultValue={row.status} name="status">
                      {ATTENDANCE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Reason
                    <input name="reason" required />
                  </label>
                  <p className="muted">
                    Leave a time, net hours, or note blank to keep the stored value.
                  </p>
                  <button type="submit">Save correction</button>
                </form>
                <form action={breakAction} className="stack">
                  <input name="recordId" type="hidden" value={row.id} />
                  <input name="workDate" type="hidden" value={register.workDate} />
                  <label>
                    Break start
                    <input name="startedAt" required type="datetime-local" />
                  </label>
                  <label>
                    Break end
                    <input name="endedAt" type="datetime-local" />
                  </label>
                  <label>
                    Break note
                    <input name="note" />
                  </label>
                  <button type="submit">Add break</button>
                </form>
              </>
            ) : (
              <p className="muted">This account cannot correct attendance.</p>
            )}
          </section>
        ))
      )}
    </main>
  );
}
