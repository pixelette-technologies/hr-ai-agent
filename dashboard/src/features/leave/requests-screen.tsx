import Link from "next/link";
import {
  canEditLeaveBalances,
  MissingSessionError,
  requireActor,
  type Actor,
} from "../../shell/actor";
import {
  fileLeaveAction,
  moveLeaveAction,
  saveLeaveDaysAction,
  saveLeaveProbationAction,
} from "./actions";
import { LeaveBalanceForm } from "./balance-form";
import { LeaveBalanceList, LeaveBalanceNote } from "./balance-list";
import { listLeaveBalances, type LeaveBalance } from "./balances";
import { LeaveFileForm, LeaveMoveForm } from "./request-forms";
import { LeaveRequestDetail, LeaveRequestList } from "./request-list";
import { LEAVE_TYPES, listLeaveRequests, type LeaveRequest } from "./requests";
import {
  isLeaveOfficer,
  LEAVE_MOVE_LABELS,
  leaveActorEmployeeId,
  leaveMovesFor,
  listLeaveEmployees,
  type LeaveMove,
} from "./workflow";

export const dynamic = "force-dynamic";

type LeaveSearchParams = {
  view?: string;
  request?: string;
  file?: string;
  person?: string;
};

export async function LeaveRequestsScreen({
  searchParams,
}: {
  searchParams?: Promise<LeaveSearchParams>;
}) {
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
          <h2>Leave</h2>
          <p>Sign in to read leave requests.</p>
          <p>
            <a href="/sign-in">Sign in</a>
          </p>
        </section>
      </main>
    );
  }

  const params = searchParams ? await searchParams : {};
  const balancesView = params.view === "balances";
  const filing = !balancesView && params.file === "1";
  const selectedRequestId = balancesView || filing ? null : (params.request ?? null);
  const selectedPersonId = balancesView ? (params.person ?? null) : null;

  const [requests, employees, actorEmployeeId, balances] = await Promise.all([
    listLeaveRequests(),
    listLeaveEmployees(),
    leaveActorEmployeeId(actor.email),
    listLeaveBalances(),
  ]);

  const moveByRequestId = new Map<string, string[]>();
  for (const request of requests) {
    const choices = leaveMovesFor(actor, request, actorEmployeeId);
    if (choices.length > 0) {
      moveByRequestId.set(request.id, choices);
    }
  }
  const actionableIds = new Set(moveByRequestId.keys());
  const selectedRequest = selectedRequestId
    ? (requests.find((request) => request.id === selectedRequestId) ?? null)
    : null;
  const selectedBalance = selectedPersonId
    ? (balances.find((balance) => balance.employeeId === selectedPersonId) ?? null)
    : null;
  const canEditBalances = canEditLeaveBalances(actor);

  return (
    <main className="leave-page">
      <div className="people-head">
        <h2>Leave</h2>
        <p className="muted">Manager then HR. Filing does not approve.</p>
        <div className="leave-view-tabs" role="tablist" aria-label="Leave sections">
          <Link
            aria-current={!balancesView ? "page" : undefined}
            className="leave-tab"
            href="/leave"
            role="tab"
          >
            Requests
          </Link>
          <Link
            aria-current={balancesView ? "page" : undefined}
            className="leave-tab"
            href="/leave?view=balances"
            id="balances-tab"
            role="tab"
          >
            Balances
          </Link>
        </div>
      </div>

      {balancesView ? (
        <BalancesSplit
          balances={balances}
          canEdit={canEditBalances}
          selected={selectedBalance}
          selectedId={selectedPersonId}
        />
      ) : (
        <RequestsSplit
          actionableIds={actionableIds}
          employees={employees}
          filing={filing}
          isOfficer={isLeaveOfficer(actor)}
          moveByRequestId={moveByRequestId}
          requests={requests}
          selected={selectedRequest}
          selectedId={selectedRequestId}
        />
      )}
    </main>
  );
}

function RequestsSplit({
  requests,
  selected,
  selectedId,
  actionableIds,
  moveByRequestId,
  filing,
  isOfficer,
  employees,
}: {
  requests: LeaveRequest[];
  selected: LeaveRequest | null;
  selectedId: string | null;
  actionableIds: ReadonlySet<string>;
  moveByRequestId: ReadonlyMap<string, string[]>;
  filing: boolean;
  isOfficer: boolean;
  employees: { id: string; fullName: string }[];
}) {
  return (
    <div className="people-split">
      <section aria-label="Leave requests" className="people-pane">
        <div className="people-pane-toolbar">
          <h3 className="people-pane-title">Requests</h3>
          {isOfficer ? (
            <Link className="btn" href="/leave?file=1" id="file-leave">
              File leave
            </Link>
          ) : null}
        </div>
        <LeaveRequestList
          actionableIds={actionableIds}
          requests={requests}
          selectedId={selectedId}
        />
      </section>
      <section aria-label="Leave request detail" className="people-pane" id="leave-moves">
        <RequestPane
          employees={employees}
          filing={filing}
          isOfficer={isOfficer}
          moveChoices={selected ? (moveByRequestId.get(selected.id) ?? []) : []}
          selected={selected}
        />
      </section>
    </div>
  );
}

function RequestPane({
  filing,
  isOfficer,
  employees,
  selected,
  moveChoices,
}: {
  filing: boolean;
  isOfficer: boolean;
  employees: { id: string; fullName: string }[];
  selected: LeaveRequest | null;
  moveChoices: string[];
}) {
  if (filing) {
    if (!isOfficer) {
      return <p className="muted people-empty">This account cannot file leave.</p>;
    }
    return (
      <div className="stack" id="file-leave-panel">
        <h3 className="people-pane-title">File leave</h3>
        <p className="muted">
          Filing stores a request as pending_manager. It does not approve it. Email stays outside
          this screen.
        </p>
        <LeaveFileForm action={fileLeaveAction} employees={employees} leaveTypes={LEAVE_TYPES} />
      </div>
    );
  }

  if (!selected) {
    return (
      <p className="muted people-empty">
        {isOfficer
          ? "Select a request to review notes, or file a new one."
          : "Select a request to review notes."}
      </p>
    );
  }

  return (
    <div className="stack">
      <h3 className="people-pane-title">{selected.employeeName}</h3>
      <LeaveRequestDetail request={selected} />
      {moveChoices.length > 0 ? (
        <div className="leave-move-block">
          <h4 className="people-pane-title">Leave move</h4>
          <p className="muted">Manager step, then HR. Email does not approve.</p>
          <LeaveMoveForm
            action={moveLeaveAction}
            choices={moveChoices.map((choice) => ({
              value: choice,
              label: LEAVE_MOVE_LABELS[choice as LeaveMove],
            }))}
            employeeLabel={`${selected.employeeName} (id ${selected.employeeId})`}
            requestId={selected.id}
          />
        </div>
      ) : (
        <p className="muted">No open move for this sign-in on this request.</p>
      )}
    </div>
  );
}

function BalancesSplit({
  balances,
  selected,
  selectedId,
  canEdit,
}: {
  balances: LeaveBalance[];
  selected: LeaveBalance | null;
  selectedId: string | null;
  canEdit: boolean;
}) {
  return (
    <div className="people-split" id="balances">
      <section aria-label="Leave balances" className="people-pane">
        <div className="people-pane-toolbar">
          <h3 className="people-pane-title">Balances</h3>
        </div>
        <LeaveBalanceNote />
        <LeaveBalanceList balances={balances} selectedId={selectedId} />
      </section>
      <section aria-label="Leave balance detail" className="people-pane">
        <BalancePane balance={selected} canEdit={canEdit} />
      </section>
    </div>
  );
}

function BalancePane({ balance, canEdit }: { balance: LeaveBalance | null; canEdit: boolean }) {
  if (!balance) {
    return <p className="muted people-empty">Select a person to view or edit balances.</p>;
  }

  if (!canEdit) {
    return (
      <>
        <h3 className="people-pane-title">{balance.employeeName}</h3>
        <dl className="people-read" id={`leave-balance-${balance.employeeId}`}>
          <dt className="muted">Annual</dt>
          <dd className="people-mono">{balance.annualDays}</dd>
          <dt className="muted">Casual</dt>
          <dd className="people-mono">{balance.casualDays}</dd>
          <dt className="muted">Sick / medical</dt>
          <dd className="people-mono">{balance.sickDays}</dd>
          <dt className="muted">Paternity</dt>
          <dd className="people-mono">{balance.paternityDays}</dd>
          <dt className="muted">Probation</dt>
          <dd>{balance.probation ? "yes" : "no"}</dd>
        </dl>
      </>
    );
  }

  return (
    <div className="stack" id={`leave-balance-${balance.employeeId}`}>
      <h3 className="people-pane-title">{balance.employeeName}</h3>
      <p className="muted people-mono">(id {balance.employeeId})</p>
      <LeaveBalanceForm
        balance={balance}
        daysAction={saveLeaveDaysAction}
        probationAction={saveLeaveProbationAction}
      />
    </div>
  );
}
