"use server";

import { redirect } from "next/navigation";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { ContractStatusError, setContractStatus } from "./status";

export async function setContractStatusAction(formData: FormData): Promise<void> {
  try {
    const actor = await requireActor();
    await setContractStatus(
      actor,
      String(formData.get("id") ?? ""),
      String(formData.get("status") ?? ""),
    );
  } catch (error) {
    if (error instanceof MissingSessionError) {
      redirect("/sign-in");
    }
    if (error instanceof ContractStatusError) {
      redirect(`/contracts?error=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }
  redirect("/contracts");
}
