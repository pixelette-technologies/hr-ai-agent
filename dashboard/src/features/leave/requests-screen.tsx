import type { CSSProperties } from "react";
import { MissingSessionError, requireActor, type Actor } from "../../shell/actor";
import { fileLeaveAction, moveLeaveAction } from "./actions";
import { LeaveBalanceList } from "./balance-list";
import { listLeaveBalances } from "./balances";
import { LeaveFileForm, LeaveMoveForm } from "./request-forms";
import { LeaveRequestList } from "./request-list";
import { LEAVE_TYPES, listLeaveRequests } from "./requests";
import {
  isLeaveOfficer,
  LEAVE_MOVE_LABELS,
  leaveActorEmployeeId,
  leaveMovesFor,
  listLeaveEmployees,
} from "./workflow";

const columns: CSSProperties = {
  display: "grid",
  gap: "1rem",
  gridTemplateColumns: "repeat(auto-fit, minmax(20rem, 1fr))",
  alignItems: "start",
};

export const dynamic = "force-dynamic";

export async function LeaveRequestsScreen() {
  let actor: Actor;
  try {
    actor = await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
    return (
      <main>
        <section className="card" id="leave-requests">
          <h2>Leave requests</h2>
          <p>Sign in to read leave requests.</p>
          <p>
            <a href="/sign-in">Sign in</a>
          </p>
        </section>
      </main>
    );
  }

  const [requests, employees, actorEmployeeId, balances] = await Promise.all([
    listLeaveRequests(),
    listLeaveEmployees(),
    leaveActorEmployeeId(actor.email),
    listLeaveBalances(),
  ]);
  const moves = requests.flatMap((request) => {
    const choices = leaveMovesFor(actor, request, actorEmployeeId);
    if (choices.length === 0) {
      return [];
    }
    return [{ request, choices }];
  });

  return (
    <main>
      <div style={columns}>
        <div>
          <LeaveRequestList requests={requests} />
          {isLeaveOfficer(actor) ? (
            <section className="card" id="file-leave">
              <h2>File leave</h2>
              <p className="muted">
                Filing stores a request as pending_manager. It does not approve it. Email stays
                outside this screen.
              </p>
              <LeaveFileForm
                action={fileLeaveAction}
                employees={employees}
                leaveTypes={LEAVE_TYPES}
              />
            </section>
          ) : null}
          <section className="card" id="leave-moves">
            <h2>Leave moves</h2>
            <p className="muted">Manager step, then HR. Email does not approve.</p>
            {moves.length === 0 ? (
              <p>No open move for this sign-in.</p>
            ) : (
              moves.map(({ request, choices }) => (
                <LeaveMoveForm
                  action={moveLeaveAction}
                  choices={choices.map((choice) => ({
                    value: choice,
                    label: LEAVE_MOVE_LABELS[choice],
                  }))}
                  employeeLabel={`${request.employeeName} (id ${request.employeeId})`}
                  key={request.id}
                  requestId={request.id}
                />
              ))
            )}
          </section>
        </div>
        <LeaveBalanceList balances={balances} />
      </div>
    </main>
  );
}
