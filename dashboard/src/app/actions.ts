"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { resetSignerPassword } from "@/auth/signers";

export async function signInAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect("/sign-in?error=1");
    }
    throw error;
  }
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/sign-in" });
}

export async function resetPasswordAction(formData: FormData): Promise<void> {
  const result = await resetSignerPassword({
    email: String(formData.get("email") ?? ""),
    recoveryCode: String(formData.get("recoveryCode") ?? ""),
    password: String(formData.get("password") ?? ""),
    confirm: String(formData.get("confirm") ?? ""),
  });
  if (!result.ok) {
    redirect(`/forgot-password?error=${result.reason}`);
  }
  redirect("/sign-in?reset=1");
}
