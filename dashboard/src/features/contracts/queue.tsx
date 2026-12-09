import { setContractStatusAction } from "./actions";
import type { ContractRequest } from "./query";
import { CONTRACT_STATUSES } from "./status";

const closedAtFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  dateStyle: "medium",
  timeStyle: "short",
});

function driveHref(link: string): string | null {
  try {
    const url = new URL(link.trim());
    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

function formatClosedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return closedAtFormat.format(date);
}

function ContractCard({ row }: { row: ContractRequest }) {
  const href = row.driveLink ? driveHref(row.driveLink) : null;
  const statusId = `contract-status-${row.id}`;
  return (
    <article
      className="card"
      id={`contract-${row.id}`}
      style={row.status === "open" ? { boxShadow: "inset 4px 0 0 var(--accent)" } : undefined}
    >
      {row.status === "open" ? <p className="muted">Open</p> : null}
      <h4>{row.subject}</h4>
      <dl className="contract-fields">
        <dt className="muted">Employee</dt>
        <dd>
          {row.employeeName ? (
            row.employeeName
          ) : row.employeeId ? (
            `Employee ${row.employeeId}`
          ) : (
            <span className="muted">No employee</span>
          )}
        </dd>
        <dt className="muted">Status</dt>
        <dd>{row.status}</dd>
        <dt className="muted">Drive link</dt>
        <dd>
          {row.driveLink && row.driveLink.trim() ? (
            href ? (
              <a href={href}>{row.driveLink.trim()}</a>
            ) : (
              row.driveLink.trim()
            )
          ) : (
            <span className="muted">No Drive link</span>
          )}
        </dd>
        <dt className="muted">Closed</dt>
        <dd>{row.closedAt ? formatClosedAt(row.closedAt) : "Not closed"}</dd>
      </dl>
      <form action={setContractStatusAction} className="contract-form">
        <input name="id" type="hidden" value={row.id} />
        <label htmlFor={statusId}>
          Status
          <select defaultValue={row.status} id={statusId} name="status">
            {CONTRACT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Save status</button>
      </form>
    </article>
  );
}

function ContractGroup({
  heading,
  headingId,
  sectionId,
  empty,
  rows,
}: {
  heading: string;
  headingId: string;
  sectionId: string;
  empty: string;
  rows: ContractRequest[];
}) {
  return (
    <section aria-labelledby={headingId} id={sectionId}>
      <h3 id={headingId}>{heading}</h3>
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <div className="stack">
          {rows.map((row) => (
            <ContractCard key={row.id} row={row} />
          ))}
        </div>
      )}
    </section>
  );
}

export function ContractQueue({
  rows,
  error = null,
}: {
  rows: ContractRequest[];
  error?: string | null;
}) {
  const open = rows.filter((row) => row.status === "open");
  const rest = rows.filter((row) => row.status !== "open");
  return (
    <div className="contract-queue">
      <style>{`
        .contract-queue > h2 { margin: 0 0 1rem; font-weight: 600; letter-spacing: -0.02em; }
        .contract-queue h3 { margin: 1.25rem 0 0.75rem; font-size: 1.15rem; }
        .contract-queue h4 { margin: 0; font-size: 1.05rem; font-weight: 600; }
        .contract-queue article > .muted { margin: 0 0 0.25rem; }
        .contract-fields { display: grid; grid-template-columns: 7.5rem 1fr; gap: 0.35rem 0.75rem; margin: 0.75rem 0 0; }
        .contract-fields dd { margin: 0; overflow-wrap: anywhere; }
        .contract-form { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: end; margin-top: 1rem; }
        .contract-form label { margin: 0; }
        .contract-form select { font: inherit; padding: 0.55rem 0.65rem; border: 1px solid var(--line); border-radius: 8px; background: white; color: var(--ink); }
        .contract-form select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        @media (max-width: 32rem) {
          .contract-fields { grid-template-columns: 1fr; }
        }
      `}</style>
      <h2>Contract queue</h2>
      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}
      <ContractGroup
        empty="No open requests."
        heading="Open"
        headingId="open-heading"
        rows={open}
        sectionId="open-contracts"
      />
      <ContractGroup
        empty="No sent, completed, or voided requests."
        heading="Sent, completed, and voided"
        headingId="other-heading"
        rows={rest}
        sectionId="other-contracts"
      />
    </div>
  );
}
