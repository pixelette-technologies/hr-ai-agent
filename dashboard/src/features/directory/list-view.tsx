import type { CSSProperties, ReactNode } from "react";
import type { DirectoryPerson } from "./model";

const chipStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  padding: "2px 8px",
  borderRadius: "999px",
  fontSize: "0.75rem",
  fontWeight: 500,
  background: "var(--fill)",
  color: "var(--fill-ink)",
};

function cell(value: string | null | undefined): string {
  const text = value?.trim() ?? "";
  return text || "—";
}

export function DirectoryList({
  people,
  selectedId = null,
  renderActions,
}: {
  people: readonly DirectoryPerson[];
  selectedId?: string | null;
  renderActions?: (person: DirectoryPerson) => ReactNode;
}) {
  return (
    <div className="table-scroll people-table-wrap">
      <table className="people-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Work email</th>
            <th>Slack user id</th>
            <th>Role</th>
            <th>Manager</th>
            <th>Start date</th>
            <th>Status</th>
            {renderActions ? <th>Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {people.map((person) => {
            const selected = selectedId === person.id;
            return (
              <tr
                className={selected ? "people-row people-row--selected" : "people-row"}
                data-email={person.workEmail ?? ""}
                data-manager={person.managerName ?? ""}
                data-name={person.fullName}
                data-role={person.role}
                data-slack={person.slackUserId ?? ""}
                data-start-date={person.startDate ?? ""}
                data-status={person.status}
                key={person.id}
              >
                <td>
                  <a className="people-row-link" href={`/directory?person=${person.id}`}>
                    {person.fullName}
                  </a>
                  <a className="people-row-record" href={`/directory/${person.id}`}>
                    Record
                  </a>
                </td>
                <td>
                  <span className={person.workEmail ? undefined : "muted"}>{cell(person.workEmail)}</span>
                </td>
                <td>
                  <span className={person.slackUserId ? "people-mono" : "muted"}>{cell(person.slackUserId)}</span>
                </td>
                <td>{person.role}</td>
                <td>
                  <span className={person.managerName ? undefined : "muted"}>{cell(person.managerName)}</span>
                </td>
                <td>
                  <span className={person.startDate ? undefined : "muted"}>{cell(person.startDate)}</span>
                </td>
                <td>
                  <span style={chipStyle}>{person.status}</span>
                </td>
                {renderActions ? (
                  <td className="people-row-actions">{renderActions(person)}</td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
