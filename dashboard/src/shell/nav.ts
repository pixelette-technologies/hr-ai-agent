import { attendanceNav } from "@/features/attendance";
import { attendanceExportNav, auditNav } from "@/features/audit";
import { contractsNav } from "@/features/contracts";
import { directoryNav } from "@/features/directory";
import { leaveBalancesNav, leaveFileNav, leaveMoveNav, leaveRequestsNav } from "@/features/leave";

export type NavItem = {
  href: string;
  label: string;
};

export const nav: NavItem[] = [
  directoryNav,
  attendanceNav,
  leaveRequestsNav,
  leaveFileNav,
  leaveMoveNav,
  leaveBalancesNav,
  contractsNav,
  auditNav,
  attendanceExportNav,
];
