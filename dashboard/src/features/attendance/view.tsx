import type { ReactNode } from "react";
import type { AttendanceRegister } from "./query";
import { ATTENDANCE_STATUSES, formatKarachi } from "./rules";

type FormAction = (formData: FormData) => void | Promise<void>;

const statusChipStyle = {
  display: "inline-block",
  background: "var(--fill)",
  color: "var(--fill-ink)",
  borderRadius: "999px",
  padding: "2px 8px",
  fontWeight: 600,
} as const;

export function AttendanceRegisterView({
  register,
  canCorrect,
  error,
  notice,
  breakAction,
  exportForm,
}: {
  register: AttendanceRegister;
  canCorrect: boolean;
  error?: string;
  notice?: string | null;
  breakAction: FormAction;
  exportForm?: ReactNode;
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
      {exportForm}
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
        <section className="card">
          <div className="table-scroll" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Check-in</th>
                  <th>Check-out</th>
                  <th>Net hours</th>
                  <th>Source</th>
                  <th>Note</th>
                  <th>Breaks</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {register.rows.map((row) => (
                  <tr id={`attendance-${row.id}`} key={row.id}>
                    <td>
                      <a href={`/directory/${row.employeeId}`}>{row.employeeName}</a>
                    </td>
                    <td>Check-in {formatKarachi(row.checkIn)}</td>
                    <td>Check-out {formatKarachi(row.checkOut)}</td>
                    <td>Net hours {row.netHours ?? "none"}</td>
                    <td>Source {row.source}</td>
                    <td>Note {row.note ?? "none"}</td>
                    <td>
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
                    </td>
                    <td>
                      <span className="chip" style={statusChipStyle}>
                        {row.status}
                      </span>
                      <p>Status {row.status}</p>
                      {row.status === "Pending HR Review" ? <p>Pending HR review.</p> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canCorrect ? (
            register.rows.map((row) => (
              <form action={breakAction} className="stack" key={`break-${row.id}`}>
                <input name="recordId" type="hidden" value={row.id} />
                <input name="workDate" type="hidden" value={register.workDate} />
                <p>{row.employeeName}</p>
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
            ))
          ) : (
            <p className="muted">This account cannot correct attendance.</p>
          )}
        </section>
      )}
    </main>
  );
}
