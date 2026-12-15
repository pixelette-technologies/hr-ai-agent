"use client";

import { useActionState } from "react";
import type { LeaveBalance, SaveLeaveBalanceState } from "./balances";

type BalanceAction = (
  previous: SaveLeaveBalanceState | null,
  formData: FormData,
) => Promise<SaveLeaveBalanceState>;

function FormMessage({ state }: { state: SaveLeaveBalanceState | null }) {
  if (state?.ok === false) {
    return (
      <p className="alert" role="alert">
        {state.message}
      </p>
    );
  }
  if (state?.ok === true) {
    return <p className="ok">Saved.</p>;
  }
  return null;
}

export function LeaveBalanceForm({
  balance,
  daysAction,
  probationAction,
}: {
  balance: LeaveBalance;
  daysAction: BalanceAction;
  probationAction: BalanceAction;
}) {
  const [probationState, saveProbation, probationPending] = useActionState(probationAction, null);
  const [daysState, saveDays, daysPending] = useActionState(daysAction, null);
  const pending = probationPending || daysPending;

  return (
    <>
      <form action={saveProbation} className="stack" id={`leave-probation-form-${balance.employeeId}`}>
        <input name="employeeId" type="hidden" value={balance.employeeId} />
        <label>
          Probation
          <input
            defaultChecked={balance.probation}
            disabled={pending}
            name="probation"
            style={{ height: "1.1rem", justifySelf: "start", padding: 0, width: "1.1rem" }}
            type="checkbox"
            value="true"
          />
        </label>
        <FormMessage state={probationState} />
        <button className="btn" disabled={pending} type="submit">
          Save probation
        </button>
      </form>
      <form action={saveDays} className="stack" id={`leave-days-form-${balance.employeeId}`}>
        <input name="employeeId" type="hidden" value={balance.employeeId} />
        <label>
          Annual days
          <input
            autoComplete="off"
            defaultValue={balance.annualDays}
            disabled={pending}
            inputMode="decimal"
            name="annualDays"
            required
            spellCheck={false}
          />
        </label>
        <label>
          Casual days
          <input
            autoComplete="off"
            defaultValue={balance.casualDays}
            disabled={pending}
            inputMode="decimal"
            name="casualDays"
            required
            spellCheck={false}
          />
        </label>
        <label>
          Sick / medical days
          <input
            autoComplete="off"
            defaultValue={balance.sickDays}
            disabled={pending}
            inputMode="decimal"
            name="sickDays"
            required
            spellCheck={false}
          />
        </label>
        <label>
          Paternity days
          <input
            autoComplete="off"
            defaultValue={balance.paternityDays}
            disabled={pending}
            inputMode="decimal"
            name="paternityDays"
            required
            spellCheck={false}
          />
        </label>
        <FormMessage state={daysState} />
        <button className="btn-primary" disabled={pending} type="submit">
          Save days
        </button>
      </form>
    </>
  );
}
