import { saveLeaveDaysAction, saveLeaveProbationAction } from "./actions";
import { LeaveBalanceForm } from "./balance-form";
import type { LeaveBalance } from "./balances";

export function LeaveBalanceNote() {
  return (
    <p className="muted" id="leave-balance-note">
      Stored annual, casual, sick/medical, and paternity days, plus probation. Starting settings, not
      confirmed policy.
    </p>
  );
}

export function LeaveBalanceList({ balances }: { balances: LeaveBalance[] }) {
  return (
    <section className="card" id="balances">
      <h2>Leave balances</h2>
      <LeaveBalanceNote />
      {balances.length === 0 ? (
        <p id="leave-balances-empty">No leave balances stored.</p>
      ) : (
        <ul className="plain">
          {balances.map((balance) => (
            <li key={balance.employeeId}>
              <article id={`leave-balance-${balance.employeeId}`}>
                <h3>
                  {balance.employeeName} (id {balance.employeeId})
                </h3>
                <p>
                  Annual {balance.annualDays}, casual {balance.casualDays}, sick/medical{" "}
                  {balance.sickDays}, paternity {balance.paternityDays}, probation{" "}
                  {balance.probation ? "yes" : "no"}.
                </p>
                <LeaveBalanceForm
                  balance={balance}
                  daysAction={saveLeaveDaysAction}
                  probationAction={saveLeaveProbationAction}
                />
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
