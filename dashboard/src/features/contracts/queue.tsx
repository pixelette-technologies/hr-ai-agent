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
    <article className="contract-row" id={`contract-${row.id}`}>
      <div className="contract-line">
        <div className="grow">
          <h4>{row.subject}</h4>
          {row.status === "open" ? <p className="muted">Open</p> : null}
        </div>
        <span className="chip">{row.status}</span>
      </div>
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
        <div className="contract-panel">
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
        .contract-queue h3 { margin: 1.25rem 0 0.75rem; font-size: 1.05rem; font-weight: 600; }
        .contract-queue .alert { margin: 0 0 12px; }
        .contract-panel {
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: 10px;
          padding: 4px 16px 8px;
        }
        .contract-row { padding: 12px 0; border-bottom: 1px solid var(--line); }
        .contract-row:last-child { border-bottom: 0; }
        .contract-line { display: flex; align-items: flex-start; gap: 12px; }
        .contract-line .grow { flex: 1; min-width: 0; }
        .contract-line h4 { margin: 0; font-size: 1rem; font-weight: 500; }
        .contract-line .muted { margin: 2px 0 0; font-size: 0.8125rem; }
        .contract-queue .chip {
          display: inline-flex;
          align-items: center;
          padding: 2px 8px;
          border-radius: 999px;
          background: var(--fill);
          color: var(--fill-ink);
          font-size: 0.75rem;
          font-weight: 500;
          white-space: nowrap;
        }
        .contract-fields { display: grid; grid-template-columns: 7.5rem 1fr; gap: 6px 12px; margin: 8px 0 0; }
        .contract-fields dt { color: var(--muted); font-size: 0.8125rem; }
        .contract-fields dd { margin: 0; overflow-wrap: anywhere; }
        .contract-form { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; margin-top: 10px; }
        .contract-form label { margin: 0; width: 9rem; max-width: 100%; }
        .contract-form select { width: 100%; }
        @media (max-width: 40rem) {
          .contract-line { flex-wrap: wrap; }
          .contract-fields { grid-template-columns: 1fr; }
          .contract-form label { width: 100%; }
        }
      `}</style>
      <h2>Contracts</h2>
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
