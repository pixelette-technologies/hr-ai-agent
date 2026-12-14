import type { CSSProperties } from "react";
import type { TodaySnapshot } from "./model";

const statsStyle: CSSProperties = {
  gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))",
};

const statStyle: CSSProperties = {
  marginTop: 0,
};

const needsYouStatStyle: CSSProperties = {
  marginTop: 0,
  background: "var(--fill)",
};

const numberStyle: CSSProperties = {
  margin: "0.2rem 0 0",
  fontSize: "1.6rem",
};

const chipStyle: CSSProperties = {
  display: "inline-block",
  marginLeft: "0.5rem",
  background: "var(--brand)",
  color: "var(--strong-ink)",
  borderRadius: "999px",
  padding: "2px 8px",
  fontSize: "0.8125rem",
};

const COUNTS = [
  ["needs-you", "Needs you"],
  ["present", "Present"],
  ["late", "Late"],
  ["on-leave", "On leave"],
] as const;

export function TodaySignedOut() {
  return (
    <main id="today">
      <section className="card">
        <h2>Today</h2>
        <p>Sign in to read today.</p>
      </section>
    </main>
  );
}

export function TodayView({ snapshot }: { snapshot: TodaySnapshot }) {
  const values = {
    "needs-you": snapshot.needsYou,
    present: snapshot.present,
    late: snapshot.late,
    "on-leave": snapshot.onLeave,
  };

  return (
    <main id="today">
      <h2>Today</h2>
      <p className="muted">{snapshot.workDate}</p>
      <div className="stack" style={statsStyle}>
        {COUNTS.map(([key, label]) => (
          <section
            className="card"
            data-today={key}
            key={key}
            style={key === "needs-you" ? needsYouStatStyle : statStyle}
          >
            <p className="muted" style={{ margin: 0 }}>
              {label}
            </p>
            <p style={numberStyle}>
              <b>{values[key]}</b>
            </p>
          </section>
        ))}
      </div>
      <p data-today="recorded">{`Recorded rows: ${snapshot.recorded}`}</p>
      <p data-today="headcount">{`Active headcount: ${snapshot.activeHeadcount}`}</p>
      <section className="card" id="needs-you">
        <h2>Needs you</h2>
        {snapshot.items.length === 0 ? (
          <p>No rows need a person.</p>
        ) : (
          <ul className="plain">
            {snapshot.items.map((item) => (
              <li data-reason={item.reason} data-today-item={item.id} key={item.id}>
                <a href={item.href}>{item.name}</a>
                {item.detail ? <span className="muted"> {item.detail}</span> : null}
                <span style={chipStyle}>{item.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
