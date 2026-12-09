import type { Metadata } from "next";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { readAuditLog, type AuditEntry } from "./query";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Audit log",
};

function formatTime(iso: string): string {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 19);
  if (date.length !== 10 || time.length !== 8) {
    return iso;
  }
  return `${date} ${time} UTC`;
}

export function AuditList({ rows }: { rows: AuditEntry[] }) {
  return (
    <section className="card" id="audit-log">
      <h2>Audit log</h2>
      {rows.length === 0 ? (
        <p className="muted">No audit rows.</p>
      ) : (
        <>
          <style>{`
            #audit-rows { list-style: none; margin: 0.25rem 0 0; padding: 0; }
            #audit-rows li + li {
              margin-top: 0.9rem;
              padding-top: 0.9rem;
              border-top: 1px solid var(--line);
            }
          `}</style>
          <ul id="audit-rows">
            {rows.map((row) => (
              <li key={row.id}>
                <span className="muted">Actor</span> {row.actor}
                <br />
                <span className="muted">Action</span> {row.action}
                <br />
                <span className="muted">Entity</span> {row.entity}
                <br />
                <span className="muted">Detail</span> {row.detail ?? ""}
                <br />
                <span className="muted">Time</span>{" "}
                <time dateTime={row.createdAt}>{formatTime(row.createdAt)}</time>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default async function AuditListPage() {
  try {
    await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
    return (
      <main>
        <section className="card" id="audit-log">
          <h2>Audit log</h2>
          <p>Sign in to read the audit log.</p>
        </section>
      </main>
    );
  }

  const rows = await readAuditLog();
  return (
    <main>
      <AuditList rows={rows} />
    </main>
  );
}
