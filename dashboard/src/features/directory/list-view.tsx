import type { ReactNode } from "react";
import type { DirectoryPerson } from "./query";

const termStyle = { color: "var(--muted)" };
const valueStyle = { margin: 0 };
const fieldsStyle = {
  display: "grid",
  gridTemplateColumns: "9rem 1fr",
  gap: "0.2rem 0.75rem",
  margin: "0 0 1rem",
};
const nameStyle = { fontSize: "1.15rem", fontWeight: 600, margin: "0 0 0.75rem" };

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
      <h3 style={nameStyle}>{person.fullName}</h3>
      <dl style={fieldsStyle}>
        <dt style={termStyle}>Work email</dt>
        <dd style={valueStyle}>{person.workEmail ?? ""}</dd>
        <dt style={termStyle}>Slack user id</dt>
        <dd style={valueStyle}>{person.slackUserId ?? ""}</dd>
        <dt style={termStyle}>Role</dt>
        <dd style={valueStyle}>{person.role}</dd>
        <dt style={termStyle}>Manager</dt>
        <dd style={valueStyle}>{person.managerName ?? ""}</dd>
        <dt style={termStyle}>Start date</dt>
        <dd style={valueStyle}>{person.startDate ?? ""}</dd>
        <dt style={termStyle}>Status</dt>
        <dd style={valueStyle}>{person.status}</dd>
      </dl>
      {renderActions ? renderActions(person) : null}
    </article>
  ));
}
