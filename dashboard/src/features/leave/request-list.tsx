import type { CSSProperties } from "react";
import type { LeaveRequest } from "./requests";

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

const STATUS_RANK: Record<LeaveRequest["status"], number> = {
  pending_hr: 0,
  pending_manager: 1,
  approved: 2,
  rejected: 3,
  cancelled: 4,
};

function statusLabel(status: LeaveRequest["status"]): string {
  return status.replaceAll("_", " ");
}

function managerCell(request: LeaveRequest): string {
  if (!request.managerId) {
    return "—";
  }
  return request.managerName?.trim() || `id ${request.managerId}`;
}

export function sortLeaveRequests(requests: readonly LeaveRequest[]): LeaveRequest[] {
  return [...requests].sort((a, b) => {
    const byStatus = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (byStatus !== 0) {
      return byStatus;
    }
    const byStart = b.startsOn.localeCompare(a.startsOn);
    if (byStart !== 0) {
      return byStart;
    }
    return Number(b.id) - Number(a.id);
  });
}

export function LeaveRequestList({
  requests,
  selectedId = null,
  actionableIds,
}: {
  requests: readonly LeaveRequest[];
  selectedId?: string | null;
  actionableIds?: ReadonlySet<string>;
}) {
  const rows = sortLeaveRequests(requests);

  if (rows.length === 0) {
    return <p id="leave-requests-empty">No leave requests.</p>;
  }

  return (
    <div className="table-scroll people-table-wrap" id="leave-requests">
      <table className="people-table">
        <thead>
          <tr>
            <th>Employee</th>
            <th>Type</th>
            <th>Dates</th>
            <th>Status</th>
            <th>Manager</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((request) => {
            const selected = selectedId === request.id;
            const needsMove = actionableIds?.has(request.id) ?? false;
            return (
              <tr
                className={selected ? "people-row people-row--selected" : "people-row"}
                data-employee-id={request.employeeId}
                data-manager={request.managerName ?? ""}
                data-manager-id={request.managerId ?? ""}
                data-name={request.employeeName}
                data-status={request.status}
                data-type={request.leaveType}
                key={request.id}
              >
                <td>
                  <a className="people-row-link" href={`/leave?request=${request.id}`}>
                    {request.employeeName}
                  </a>
                  <span className="muted people-mono"> (id {request.employeeId})</span>
                  {needsMove ? <span className="leave-row-flag">Action</span> : null}
                </td>
                <td>{request.leaveType}</td>
                <td className="people-mono">
                  {request.startsOn} to {request.endsOn}
                </td>
                <td>
                  <span style={chipStyle}>{statusLabel(request.status)}</span>
                </td>
                <td>
                  <span className={request.managerId ? undefined : "muted"}>
                    {request.managerId ? managerCell(request) : "None"}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function LeaveRequestDetail({ request }: { request: LeaveRequest }) {
  return (
    <dl className="people-read" id={`leave-request-${request.id}`}>
      <dt className="muted">Request id</dt>
      <dd className="people-mono">{request.id}</dd>
      <dt className="muted">Employee</dt>
      <dd>
        {request.employeeName} (id {request.employeeId})
      </dd>
      <dt className="muted">Type</dt>
      <dd>{request.leaveType}</dd>
      <dt className="muted">Dates</dt>
      <dd className="people-mono">
        {request.startsOn} to {request.endsOn}
      </dd>
      <dt className="muted">Status</dt>
      <dd>
        <span style={chipStyle}>{statusLabel(request.status)}</span>
      </dd>
      <dt className="muted">Manager</dt>
      <dd>
        {request.managerId
          ? request.managerName
            ? `${request.managerName} (id ${request.managerId})`
            : `id ${request.managerId}`
          : "None"}
      </dd>
      <dt className="muted">Manager note</dt>
      <dd style={{ whiteSpace: "pre-wrap" }}>{request.managerNote ?? "None"}</dd>
      <dt className="muted">HR note</dt>
      <dd style={{ whiteSpace: "pre-wrap" }}>{request.hrNote ?? "None"}</dd>
    </dl>
  );
}
