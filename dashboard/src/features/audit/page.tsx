import type { ReactNode } from "react";
import type { Metadata } from "next";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { readAuditLog, type AuditEntry } from "./query";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Audit",
};

function formatTime(iso: string): string {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 19);
  if (date.length !== 10 || time.length !== 8) {
    return iso;
  }
  return `${date} ${time} UTC`;
}

function AuditScreen({ children }: { children: ReactNode }) {
  return (
    <main>
      <h2>Audit</h2>
      <section className="card" id="audit-log">
        {children}
      </section>
    </main>
  );
}

export function AuditList({ rows }: { rows: AuditEntry[] }) {
  return (
    <AuditScreen>
      {rows.length === 0 ? (
        <p className="muted">No audit rows.</p>
      ) : (
        <div className="stack" id="audit-rows">
          {rows.map((row) => (
            <div key={row.id}>
              <span className="muted">Action</span> {row.action}
              {" · "}
              <span className="muted">Entity</span> {row.entity}
              {" · "}
              <span className="muted">Detail</span> {row.detail ?? ""}
              <br />
              <span className="muted">Actor</span> {row.actor}
              {" · "}
              <span className="muted">Time</span>{" "}
              <time dateTime={row.createdAt}>{formatTime(row.createdAt)}</time>
            </div>
          ))}
        </div>
      )}
    </AuditScreen>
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
      <AuditScreen>
        <p>Sign in to read the audit log.</p>
      </AuditScreen>
    );
  }

  const rows = await readAuditLog();
  return <AuditList rows={rows} />;
}
