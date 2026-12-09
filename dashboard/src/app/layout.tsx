import type { Metadata } from "next";
import { signOutAction } from "./actions";
import { auth } from "@/auth";
import { actorFromSession, MissingSessionError } from "@/shell/actor";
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
    <html lang="en">
      <body>
        <div className="wrap">
          <header className="top">
            <h1>HR</h1>
            {email ? (
              <form action={signOutAction}>
                <button className="secondary" type="submit">
                  Sign out
                </button>
              </form>
            ) : (
              <a href="/sign-in">Sign in</a>
            )}
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
