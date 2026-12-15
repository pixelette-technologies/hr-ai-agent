export { LeaveBalancesScreen } from "./balances-screen";
export { listLeaveBalances, saveLeaveBalance } from "./balances";
export { LeaveRequestsScreen } from "./requests-screen";
export { listLeaveRequests } from "./requests";
export { fileLeaveRequest, moveLeaveRequest } from "./workflow";

export const leaveRequestsNav = {
  href: "/leave",
  label: "Leave requests",
};

export const leaveBalancesNav = {
  href: "/leave?view=balances",
  label: "Leave balances",
};

export const leaveNav = [leaveRequestsNav, leaveBalancesNav];

export const leaveFileNav = {
  href: "/leave?file=1",
  label: "File leave",
};

export const leaveMoveNav = {
  href: "/leave",
  label: "Leave moves",
};
