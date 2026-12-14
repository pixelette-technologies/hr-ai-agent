import type { CSSProperties, ReactNode } from "react";
import type { DirectoryPerson } from "./query";

const fieldsStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "9rem 1fr",
  gap: "0.2rem 0.75rem",
  margin: 0,
};

const nameStyle: CSSProperties = {
  fontSize: "1.15rem",
  fontWeight: 500,
  margin: "0 0 0.75rem",
};

const valueStyle: CSSProperties = { margin: 0 };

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

export function DirectoryList({
  people,
  renderActions,
}: {
  people: readonly DirectoryPerson[];
  renderActions?: (person: DirectoryPerson) => ReactNode;
}) {
  return people.map((person) => (
    <article
      className="card"
      data-email={person.workEmail ?? ""}
      data-manager={person.managerName ?? ""}
      data-name={person.fullName}
      data-role={person.role}
      data-slack={person.slackUserId ?? ""}
      data-start-date={person.startDate ?? ""}
      data-status={person.status}
      key={person.id}
    >
      <h3 style={nameStyle}>
        <a href={`/directory/${person.id}`}>{person.fullName}</a>
      </h3>
      <dl style={fieldsStyle}>
        <dt className="muted">Work email</dt>
        <dd style={valueStyle}>{person.workEmail ?? ""}</dd>
        <dt className="muted">Slack user id</dt>
        <dd style={valueStyle}>{person.slackUserId ?? ""}</dd>
        <dt className="muted">Role</dt>
        <dd style={valueStyle}>{person.role}</dd>
        <dt className="muted">Manager</dt>
        <dd style={valueStyle}>{person.managerName ?? ""}</dd>
        <dt className="muted">Start date</dt>
        <dd style={valueStyle}>{person.startDate ?? ""}</dd>
        <dt className="muted">Status</dt>
        <dd style={valueStyle}>
          <span style={chipStyle}>{person.status}</span>
        </dd>
      </dl>
      {renderActions ? renderActions(person) : null}
    </article>
  ));
}
