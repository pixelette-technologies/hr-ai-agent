"use client";

import { useActionState, useState } from "react";

type LeaveFormState = { ok: true } | { ok: false; message: string };

type LeaveAction = (
  previous: LeaveFormState | null,
  formData: FormData,
) => Promise<LeaveFormState>;

function FormMessage({ state }: { state: LeaveFormState | null }) {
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

export function LeaveFileForm({
  employees,
  leaveTypes,
  action,
}: {
  employees: { id: string; fullName: string }[];
  leaveTypes: readonly string[];
  action: LeaveAction;
}) {
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form action={formAction} className="stack" id="file-leave-form">
      {employees.length === 0 ? (
        <p>No employee to file for.</p>
      ) : (
        <label>
          Employee
          <select disabled={pending} name="employeeId" required>
            {employees.map((person) => (
              <option key={person.id} value={person.id}>
                {person.fullName}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Type
        <select disabled={pending} name="leaveType" required>
          {leaveTypes.map((leaveType) => (
            <option key={leaveType} value={leaveType}>
              {leaveType}
            </option>
          ))}
        </select>
      </label>
      <label>
        Starts
        <input disabled={pending} name="startsOn" required type="date" />
      </label>
      <label>
        Ends
        <input disabled={pending} name="endsOn" required type="date" />
      </label>
      <FormMessage state={state} />
      <button
        className="btn-primary"
        disabled={pending || employees.length === 0}
        type="submit"
      >
        File request
      </button>
    </form>
  );
}

export function LeaveMoveForm({
  requestId,
  employeeLabel,
  choices,
  action,
}: {
  requestId: string;
  employeeLabel: string;
  choices: { value: string; label: string }[];
  action: LeaveAction;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [move, setMove] = useState(choices[0]?.value ?? "");

  return (
    <form action={formAction} className="stack" id={`leave-move-form-${requestId}`}>
      <input name="requestId" type="hidden" value={requestId} />
      <p>
        {employeeLabel} (request {requestId})
      </p>
      <label>
        Move
        <select
          disabled={pending}
          name="move"
          onChange={(event) => setMove(event.target.value)}
          required
          value={move}
        >
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Note
        <textarea disabled={pending} name="note" required={move === "reject"} rows={3} />
      </label>
      <p className="muted">A rejection needs a typed reason.</p>
      <FormMessage state={state} />
      <button className="btn-primary" disabled={pending} type="submit">
        Save move
      </button>
    </form>
  );
}
