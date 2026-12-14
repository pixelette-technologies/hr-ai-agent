import type { Metadata } from "next";
import { auth } from "@/auth";
import { actorFromSession, MissingSessionError } from "@/shell/actor";
import { Shell } from "@/shell/chrome";
import { newsreader, outfit } from "@/shell/fonts";
import { SignedOut } from "@/shell/signed-out";
import { ThemeBoot } from "@/shell/theme-boot";
import "./globals.css";

export const metadata: Metadata = {
  title: "HR",
  description: "HR dashboard",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const session = await auth();
  let email: string | null = null;
  try {
    email = actorFromSession(session?.user?.email).email;
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
  }

  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${outfit.variable}`}
      data-theme="light"
      suppressHydrationWarning
    >
      <body className={outfit.className}>
        <ThemeBoot />
        {email ? <Shell email={email}>{children}</Shell> : <SignedOut>{children}</SignedOut>}
      </body>
    </html>
  );
}
