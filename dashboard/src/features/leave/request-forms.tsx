"use client";

import type { CSSProperties } from "react";
import { useActionState } from "react";

const fieldStyle: CSSProperties = {
  font: "inherit",
  padding: "0.55rem 0.65rem",
  border: "1px solid var(--line)",
  borderRadius: "8px",
  background: "white",
  color: "var(--ink)",
};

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
          <select disabled={pending} name="employeeId" required style={fieldStyle}>
            {employees.map((person) => (
              <option key={person.id} value={person.id}>
                {person.fullName} (id {person.id})
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Type
        <select disabled={pending} name="leaveType" required style={fieldStyle}>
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
      <button disabled={pending || employees.length === 0} type="submit">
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

  return (
    <form action={formAction} className="stack" id={`leave-move-form-${requestId}`}>
      <input name="requestId" type="hidden" value={requestId} />
      <p>
        {employeeLabel} (request {requestId})
      </p>
      <label>
        Move
        <select disabled={pending} name="move" required style={fieldStyle}>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Note
        <textarea disabled={pending} name="note" rows={3} style={fieldStyle} />
      </label>
      <FormMessage state={state} />
      <button disabled={pending} type="submit">
        Save move
      </button>
    </form>
  );
}
