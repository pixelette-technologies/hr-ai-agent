import type { LeaveRequest } from "./requests";

function managerLabel(request: LeaveRequest): string {
  if (!request.managerId) {
    return "None";
  }
  if (request.managerName) {
    return `${request.managerName} (id ${request.managerId})`;
  }
  return `id ${request.managerId}`;
}

export function LeaveRequestList({ requests }: { requests: LeaveRequest[] }) {
  return (
    <section className="card" id="leave-requests">
      <h2>Leave requests</h2>
      {requests.length === 0 ? (
        <p id="leave-requests-empty">No leave requests.</p>
      ) : (
        <ul className="plain">
          {requests.map((request) => (
            <li key={request.id}>
              <article id={`leave-request-${request.id}`}>
                <h3>
                  {request.employeeName} (id {request.employeeId})
                </h3>
                <p>Request id: {request.id}</p>
                <p>Type: {request.leaveType}</p>
                <p>
                  Dates: {request.startsOn} to {request.endsOn}
                </p>
                <p>Status: {request.status}</p>
                <p>Manager: {managerLabel(request)}</p>
                <p style={{ whiteSpace: "pre-wrap" }}>
                  Manager note: {request.managerNote ?? "None"}
                </p>
                <p style={{ whiteSpace: "pre-wrap" }}>HR note: {request.hrNote ?? "None"}</p>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
