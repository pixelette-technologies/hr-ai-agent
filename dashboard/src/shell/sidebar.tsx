"use client";

import { usePathname } from "next/navigation";

type Item = {
  href: string;
  label: string;
};

function isCurrent(href: string, pathname: string): boolean {
  const hash = href.indexOf("#");
  if (hash !== -1) {
    return false;
  }
  return href === pathname;
}

export function Sidebar({ items }: { items: Item[] }) {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <p className="brand">HR</p>
      <nav aria-label="Dashboard" className="nav">
        {items.map((item) => (
          <a
            aria-current={isCurrent(item.href, pathname) ? "page" : undefined}
            href={item.href}
            key={item.href}
          >
            {item.label}
          </a>
        ))}
      </nav>
    </aside>
  );
}
