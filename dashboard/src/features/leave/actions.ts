"use server";

import { refresh } from "next/cache";
import { MissingSessionError, requireActor } from "../../shell/actor";
import {
  LeaveBalanceForbiddenError,
  LeaveBalanceInputError,
  LeaveBalanceNotFoundError,
  saveLeaveBalance,
  type SaveLeaveBalanceState,
} from "./balances";
import {
  fileLeaveRequest,
  LeaveRequestForbiddenError,
  LeaveRequestInputError,
  LeaveRequestNotFoundError,
  moveLeaveRequest,
  type LeaveFormState,
} from "./workflow";

function knownLeaveFailure(error: unknown): LeaveFormState | null {
  if (
    error instanceof LeaveRequestForbiddenError ||
    error instanceof LeaveRequestInputError ||
    error instanceof LeaveRequestNotFoundError ||
    error instanceof MissingSessionError
  ) {
    return { ok: false, message: error.message };
  }
  return null;
}

function knownFailure(error: unknown): SaveLeaveBalanceState | null {
  if (
    error instanceof LeaveBalanceForbiddenError ||
    error instanceof LeaveBalanceInputError ||
    error instanceof LeaveBalanceNotFoundError ||
    error instanceof MissingSessionError
  ) {
    return { ok: false, message: error.message };
  }
  return null;
}

export async function saveLeaveProbationAction(
  _previous: SaveLeaveBalanceState | null,
  formData: FormData,
): Promise<SaveLeaveBalanceState> {
  try {
    const actor = await requireActor();
    await saveLeaveBalance(actor, {
      employeeId: String(formData.get("employeeId") ?? ""),
      probation: formData.get("probation") === "true",
    });
    refresh();
    return { ok: true };
  } catch (error) {
    const failure = knownFailure(error);
    if (failure) {
      return failure;
    }
    throw error;
  }
}

export async function saveLeaveDaysAction(
  _previous: SaveLeaveBalanceState | null,
  formData: FormData,
): Promise<SaveLeaveBalanceState> {
  try {
    const actor = await requireActor();
    await saveLeaveBalance(actor, {
      employeeId: String(formData.get("employeeId") ?? ""),
      sickDays: String(formData.get("sickDays") ?? ""),
      casualDays: String(formData.get("casualDays") ?? ""),
      annualDays: String(formData.get("annualDays") ?? ""),
      paternityDays: String(formData.get("paternityDays") ?? ""),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    const failure = knownFailure(error);
    if (failure) {
      return failure;
    }
    throw error;
  }
}

export async function fileLeaveAction(
  _previous: LeaveFormState | null,
  formData: FormData,
): Promise<LeaveFormState> {
  try {
    const actor = await requireActor();
    await fileLeaveRequest(actor, {
      employeeId: String(formData.get("employeeId") ?? ""),
      leaveType: String(formData.get("leaveType") ?? ""),
      startsOn: String(formData.get("startsOn") ?? ""),
      endsOn: String(formData.get("endsOn") ?? ""),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    const failure = knownLeaveFailure(error);
    if (failure) {
      return failure;
    }
    throw error;
  }
}

export async function moveLeaveAction(
  _previous: LeaveFormState | null,
  formData: FormData,
): Promise<LeaveFormState> {
  try {
    const actor = await requireActor();
    await moveLeaveRequest(actor, {
      requestId: String(formData.get("requestId") ?? ""),
      move: String(formData.get("move") ?? ""),
      note: String(formData.get("note") ?? ""),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    const failure = knownLeaveFailure(error);
    if (failure) {
      return failure;
    }
    throw error;
  }
}
