"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

const BARE = new Set(["/sign-in", "/forgot-password"]);

export function SignedOut({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (BARE.has(pathname)) {
    return children;
  }

  return (
    <div className="wrap">
      <p className="entry">
        <a href="/sign-in">Sign in</a>
      </p>
      {children}
    </div>
  );
}
