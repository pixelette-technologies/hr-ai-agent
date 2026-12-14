import type { ReactNode } from "react";
import { signOutAction } from "@/app/actions";
import { pakistanHeaderDate } from "./pakistan-date";
import { nav } from "./nav";
import { Sidebar } from "./sidebar";
import { ThemeToggle } from "./theme-toggle";

export function Shell({ email, children }: { email: string; children: ReactNode }) {
  const date = pakistanHeaderDate();

  return (
    <div className="shell">
      <Sidebar items={nav} />
      <div className="workspace">
        <header className="bar">
          <div>
            <h1>{date.title}</h1>
            <p className="sub">{date.sub}</p>
          </div>
          <div className="bar-actions">
            <p className="user">{email}</p>
            <ThemeToggle />
            <form action={signOutAction}>
              <button className="btn" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
