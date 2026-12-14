import { attendanceNav } from "@/features/attendance";
import { auditNav } from "@/features/audit";
import { contractsNav } from "@/features/contracts";
import { directoryNav } from "@/features/directory";
import { leaveRequestsNav } from "@/features/leave";

export type NavItem = {
  href: string;
  label: string;
};

export const nav: NavItem[] = [
  { href: "/", label: "Today" },
  attendanceNav,
  directoryNav,
  { href: leaveRequestsNav.href, label: "Leave" },
  contractsNav,
  { href: auditNav.href, label: "Audit" },
];
