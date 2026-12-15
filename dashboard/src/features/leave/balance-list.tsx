import type { CSSProperties } from "react";
import type { LeaveBalance } from "./balances";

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

export function LeaveBalanceNote() {
  return (
    <p className="muted" id="leave-balance-note">
      Stored annual, casual, sick/medical, and paternity days, plus probation. Starting settings, not
      confirmed policy.
    </p>
  );
}

export function LeaveBalanceList({
  balances,
  selectedId = null,
}: {
  balances: readonly LeaveBalance[];
  selectedId?: string | null;
}) {
  if (balances.length === 0) {
    return <p id="leave-balances-empty">No leave balances stored.</p>;
  }

  const rows = [...balances].sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName, undefined, { sensitivity: "base" }),
  );

  return (
    <div className="table-scroll people-table-wrap">
      <table className="people-table">
        <thead>
          <tr>
            <th>Employee</th>
            <th>Annual</th>
            <th>Casual</th>
            <th>Sick</th>
            <th>Paternity</th>
            <th>Probation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((balance) => {
            const selected = selectedId === balance.employeeId;
            return (
              <tr
                className={selected ? "people-row people-row--selected" : "people-row"}
                data-annual={balance.annualDays}
                data-casual={balance.casualDays}
                data-name={balance.employeeName}
                data-paternity={balance.paternityDays}
                data-probation={balance.probation ? "yes" : "no"}
                data-sick={balance.sickDays}
                key={balance.employeeId}
              >
                <td>
                  <a
                    className="people-row-link"
                    href={`/leave?view=balances&person=${balance.employeeId}`}
                  >
                    {balance.employeeName}
                  </a>
                  <span className="muted people-mono"> (id {balance.employeeId})</span>
                </td>
                <td className="people-mono">{balance.annualDays}</td>
                <td className="people-mono">{balance.casualDays}</td>
                <td className="people-mono">{balance.sickDays}</td>
                <td className="people-mono">{balance.paternityDays}</td>
                <td>
                  {balance.probation ? (
                    <span style={chipStyle}>yes</span>
                  ) : (
                    <span className="muted">no</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
