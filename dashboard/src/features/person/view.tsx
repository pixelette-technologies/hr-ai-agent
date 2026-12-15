import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ATTENDANCE_SOURCES,
  ATTENDANCE_STATUSES,
  formatKarachi,
  toDateTimeLocal,
} from "@/features/attendance/rules";
import type { EmployeeAttendanceRow } from "@/features/attendance/query";
import {
  DIRECTORY_ROLES,
  DIRECTORY_STATUSES,
  type DirectoryPerson,
} from "@/features/directory/model";

type FormAction = (formData: FormData) => void | Promise<void>;

const nameStyle: CSSProperties = {
  margin: "0 0 4px",
  fontSize: "2.4rem",
  lineHeight: 1,
};

const chipStyle: CSSProperties = {
  display: "inline-block",
  background: "var(--fill)",
  color: "var(--fill-ink)",
  borderRadius: "999px",
  padding: "2px 8px",
  fontWeight: 600,
};

const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  textAlign: "left",
};

const actionRowStyle: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "0.5rem",
  marginTop: "0.75rem",
};

export function PersonSignedOut() {
  return (
    <main>
      <h2>Person</h2>
      <section className="card">
        <p>Sign in to read this person.</p>
        <p>
          <a href="/sign-in">Sign in</a>
        </p>
      </section>
    </main>
  );
}

export function PersonMissing() {
  return (
    <main>
      <h2>Person</h2>
      <section className="card">
        <p>This person is not on the working list.</p>
        <p>
          <Link href="/directory">People</Link>
        </p>
      </section>
    </main>
  );
}

export function PersonView({
  person,
  people,
  rows,
  canCorrect,
  canEdit,
  onWorkingList = true,
  correctAction,
  updateAction,
  leftAction,
  softDeleteAction,
}: {
  person: DirectoryPerson;
  people: readonly DirectoryPerson[];
  rows: readonly EmployeeAttendanceRow[];
  canCorrect: boolean;
  canEdit: boolean;
  onWorkingList?: boolean;
  correctAction: FormAction;
  updateAction: FormAction;
  leftAction: FormAction;
  softDeleteAction: FormAction;
}) {
  const latest = rows[0];

  return (
    <main>
      <p>
        <Link href="/directory">People</Link>
      </p>
      <p className="muted">Employee</p>
      <h2 style={nameStyle}>{person.fullName}</h2>
      {person.workEmail ? <p className="muted">{person.workEmail}</p> : null}
      {latest ? (
        <p className="muted">
          {latest.workDate} {latest.source} {formatKarachi(latest.checkIn)}
        </p>
      ) : null}
      <section className="card">
        {rows.length === 0 ? (
          <p>No attendance rows for this person.</p>
        ) : (
          <>
            <p className="muted">Stored rows, newest first.</p>
            <div className="table-scroll" style={{ overflowX: "auto" }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th>Date</th>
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
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.workDate}</td>
                      <td>{formatKarachi(row.checkIn)}</td>
                      <td>{formatKarachi(row.checkOut)}</td>
                      <td>{row.netHours ?? "none"}</td>
                      <td>{row.source}</td>
                      <td>{row.note ?? "none"}</td>
                      <td>
                        <BreakList row={row} />
                      </td>
                      <td>
                        <span style={chipStyle}>{row.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
      {rows.length > 0 ? (
        <section className="card">
          <h2>Correction</h2>
          {canCorrect ? (
            <>
              <p className="muted">Notes and the reason stay ASCII.</p>
              {rows.map((row, index) => (
                <form
                  action={correctAction}
                  autoComplete="off"
                  className="stack"
                  id={index === 0 ? "correct" : undefined}
                  key={row.id}
                  style={index === 0 ? undefined : { marginTop: "1.25rem" }}
                >
                  <input name="recordId" type="hidden" value={row.id} />
                  <input name="workDate" type="hidden" value={row.workDate} />
                  <p>{row.workDate}</p>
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
                    <input defaultValue={row.netHours ?? ""} name="netHours" type="text" />
                  </label>
                  <label>
                    Source
                    <select defaultValue={row.source} name="source" required>
                      {ATTENDANCE_SOURCES.map((source) => (
                        <option key={source} value={source}>
                          {source}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Status
                    <select defaultValue={row.status} name="status" required>
                      {ATTENDANCE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Note
                    <input defaultValue={row.note ?? ""} name="note" type="text" />
                  </label>
                  <label>
                    Reason
                    <input name="reason" required type="text" />
                  </label>
                  <button className="btn-primary" type="submit">
                    Save correction
                  </button>
                </form>
              ))}
            </>
          ) : (
            <p className="muted">This account cannot correct attendance.</p>
          )}
        </section>
      ) : null}
      <section className="card">
        <h2>Directory</h2>
        {onWorkingList ? null : <p>This person is off the working list.</p>}
        {canEdit && onWorkingList ? (
          <>
            <form action={updateAction} autoComplete="off" className="stack">
              <input name="id" type="hidden" value={person.id} />
              <PersonFields people={people} person={person} />
              <button className="btn-primary" type="submit">
                Save person
              </button>
            </form>
            <div style={actionRowStyle}>
              {person.status === "active" ? (
                <form action={leftAction}>
                  <input name="id" type="hidden" value={person.id} />
                  <button className="btn" type="submit">
                    Mark left
                  </button>
                </form>
              ) : null}
              <form action={softDeleteAction}>
                <input name="id" type="hidden" value={person.id} />
                <button className="btn" type="submit">
                  Soft-delete
                </button>
              </form>
            </div>
          </>
        ) : (
          <PersonFieldsRead person={person} />
        )}
      </section>
    </main>
  );
}

function BreakList({ row }: { row: EmployeeAttendanceRow }) {
  if (row.breaks.length === 0) {
    return <p className="muted">No breaks</p>;
  }
  return (
    <ul className="plain">
      {row.breaks.map((item) => (
        <li key={item.id}>
          {formatKarachi(item.startedAt)} to {formatKarachi(item.endedAt)}
          {item.note ? ` (${item.note})` : ""}
        </li>
      ))}
    </ul>
  );
}

function PersonFields({
  people,
  person,
}: {
  people: readonly DirectoryPerson[];
  person: DirectoryPerson;
}) {
  return (
    <>
      <label>
        Name
        <input defaultValue={person.fullName} name="fullName" required type="text" />
      </label>
      <label>
        Work email
        <input
          defaultValue={person.workEmail ?? ""}
          name="workEmail"
          spellCheck={false}
          type="email"
        />
      </label>
      <label>
        Slack user id
        <input
          defaultValue={person.slackUserId ?? ""}
          name="slackUserId"
          spellCheck={false}
          type="text"
        />
      </label>
      <label>
        Role
        <select defaultValue={person.role} name="role" required>
          {DIRECTORY_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </label>
      <label>
        Manager
        <ManagerSelect
          people={people}
          selectedId={person.managerId}
          selectedName={person.managerName}
        />
      </label>
      <label>
        Start date
        <input defaultValue={person.startDate ?? ""} name="startDate" type="date" />
      </label>
      <label>
        Status
        <select defaultValue={person.status} name="status" required>
          {DIRECTORY_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function PersonFieldsRead({ person }: { person: DirectoryPerson }) {
  return (
    <dl>
      <dt className="muted">Work email</dt>
      <dd>{person.workEmail ?? ""}</dd>
      <dt className="muted">Slack user id</dt>
      <dd>{person.slackUserId ?? ""}</dd>
      <dt className="muted">Role</dt>
      <dd>{person.role}</dd>
      <dt className="muted">Manager</dt>
      <dd>{person.managerName ?? ""}</dd>
      <dt className="muted">Start date</dt>
      <dd>{person.startDate ?? ""}</dd>
      <dt className="muted">Status</dt>
      <dd>
        <span style={chipStyle}>{person.status}</span>
      </dd>
    </dl>
  );
}

function ManagerSelect({
  people,
  selectedId,
  selectedName,
}: {
  people: readonly DirectoryPerson[];
  selectedId: string | null;
  selectedName: string | null;
}) {
  const options = people.map((person) => ({ id: person.id, label: person.fullName }));
  if (selectedId && !options.some((option) => option.id === selectedId)) {
    options.push({ id: selectedId, label: selectedName ?? selectedId });
  }
  return (
    <select defaultValue={selectedId ?? ""} name="managerId">
      <option value="">None</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
