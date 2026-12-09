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

async function runDirectoryWrite(work: (actor: Actor) => Promise<void>): Promise<void> {
  try {
    const actor = await requireActor();
    await work(actor);
  } catch (error) {
    if (error instanceof MissingSessionError) {
      redirect("/sign-in");
    }
    revalidatePath("/directory");
    redirect(`/directory?error=${encodeURIComponent(publicMessage(error))}`);
  }
  revalidatePath("/directory");
  redirect("/directory?saved=1");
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
  await runDirectoryWrite((actor) =>
    updateEmployee(actor, String(formData.get("id") ?? ""), readDirectoryInput(formData)),
  );
}

export async function markLeftAction(formData: FormData): Promise<void> {
  await runDirectoryWrite((actor) => markLeft(actor, String(formData.get("id") ?? "")));
}

export async function softDeleteEmployeeAction(formData: FormData): Promise<void> {
  await runDirectoryWrite((actor) => softDeleteEmployee(actor, String(formData.get("id") ?? "")));
}
