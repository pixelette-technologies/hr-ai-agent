import type { Role } from "../../shell/actor";

export const DIRECTORY_ROLES = ["ADMIN", "HR", "CEO", "MANAGER", "EMPLOYEE"] as const satisfies readonly Role[];

export const DIRECTORY_STATUSES = ["active", "left"] as const;

export type DirectoryStatus = (typeof DIRECTORY_STATUSES)[number];

export type DirectoryPerson = {
  id: string;
  fullName: string;
  workEmail: string | null;
  slackUserId: string | null;
  role: Role;
  managerId: string | null;
  managerName: string | null;
  startDate: string | null;
  status: DirectoryStatus;
};

export function isDirectoryRole(value: string): value is Role {
  return (DIRECTORY_ROLES as readonly string[]).includes(value);
}

export function isDirectoryStatus(value: string): value is DirectoryStatus {
  return (DIRECTORY_STATUSES as readonly string[]).includes(value);
}
