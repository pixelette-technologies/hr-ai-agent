"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MissingSessionError, requireActor, type Actor } from "../../shell/actor";
import {
  createEmployee,
  DirectoryDeniedError,
  DirectoryWriteError,
  markLeft,
  readDirectoryInput,
  softDeleteEmployee,
  updateEmployee,
} from "./writes";

function directoryPath(params: { saved?: boolean; error?: string; person?: string | null }): string {
  const query = new URLSearchParams();
  if (params.saved) {
    query.set("saved", "1");
  }
  if (params.error) {
    query.set("error", params.error);
  }
  const person = params.person?.trim() ?? "";
  if (/^[1-9]\d*$/.test(person)) {
    query.set("person", person);
  }
  const qs = query.toString();
  return qs ? `/directory?${qs}` : "/directory";
}

async function runDirectoryWrite(
  work: (actor: Actor) => Promise<void>,
  options: { personId?: string | null } = {},
): Promise<void> {
  const personId = options.personId ?? null;
  try {
    const actor = await requireActor();
    await work(actor);
  } catch (error) {
    if (error instanceof MissingSessionError) {
      redirect("/sign-in");
    }
    revalidatePath("/directory");
    redirect(
      directoryPath({
        error: publicMessage(error),
        person: personId,
      }),
    );
  }
  revalidatePath("/directory");
  redirect(directoryPath({ saved: true, person: personId }));
}

function publicMessage(error: unknown): string {
  if (error instanceof DirectoryDeniedError || error instanceof DirectoryWriteError) {
    return error.message;
  }
  return "The directory could not be saved.";
}

export async function createEmployeeAction(formData: FormData): Promise<void> {
  await runDirectoryWrite(async (actor) => {
    await createEmployee(actor, readDirectoryInput(formData));
  });
}

export async function updateEmployeeAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await runDirectoryWrite(
    (actor) => updateEmployee(actor, id, readDirectoryInput(formData)),
    { personId: id },
  );
}

export async function markLeftAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await runDirectoryWrite((actor) => markLeft(actor, id), { personId: id });
}

export async function softDeleteEmployeeAction(formData: FormData): Promise<void> {
  await runDirectoryWrite((actor) => softDeleteEmployee(actor, String(formData.get("id") ?? "")));
}
