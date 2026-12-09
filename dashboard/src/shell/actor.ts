export type Role = "ADMIN" | "HR" | "CEO" | "MANAGER" | "EMPLOYEE";

export type Actor = {
  id: string;
  email: string;
  role: Role;
  changeDirectory: boolean;
  correctAttendance: boolean;
  editLeaveBalances: boolean;
};

const DASHBOARD_SIGNERS: Record<
  string,
  Pick<Actor, "role" | "changeDirectory" | "correctAttendance" | "editLeaveBalances">
> = {
  "hr@pixelette.tech": {
    role: "HR",
    changeDirectory: true,
    correctAttendance: true,
    editLeaveBalances: true,
  },
  "admin@pixelette.tech": {
    role: "ADMIN",
    changeDirectory: true,
    correctAttendance: true,
    editLeaveBalances: true,
  },
};

export function dashboardSignerEmails(): string[] {
  return Object.keys(DASHBOARD_SIGNERS);
}

export function isDashboardSigner(email: string): boolean {
  return Object.hasOwn(DASHBOARD_SIGNERS, email.trim().toLowerCase());
}

export class MissingSessionError extends Error {
  constructor() {
    super("Sign in is required");
    this.name = "MissingSessionError";
  }
}

export function actorFromSession(email: string | null | undefined): Actor {
  if (!email) {
    throw new MissingSessionError();
  }
  const normalized = email.trim().toLowerCase();
  const signer = DASHBOARD_SIGNERS[normalized];
  if (!signer) {
    throw new MissingSessionError();
  }
  return {
    id: normalized,
    email: normalized,
    role: signer.role,
    changeDirectory: signer.changeDirectory,
    correctAttendance: signer.correctAttendance,
    editLeaveBalances: signer.editLeaveBalances,
  };
}

export async function requireActor(): Promise<Actor> {
  const { auth } = await import("../auth");
  const session = await auth();
  return actorFromSession(session?.user?.email);
}

export function canChangeDirectory(actor: Actor): boolean {
  return actor.changeDirectory;
}

export function canCorrectAttendance(actor: Actor): boolean {
  return actor.correctAttendance;
}

export function canEditLeaveBalances(actor: Actor): boolean {
  return actor.editLeaveBalances;
}
