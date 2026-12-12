"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Servers" },
  { href: "/leaderboards", label: "Leaderboards" },
  { href: "/clans", label: "Clans" },
  { href: "/chat", label: "Chat" },
  { href: "/friends", label: "Friends" },
] as const;

export function Tabs() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/play") : path.startsWith(href));
  return (
    <nav className="tabs" aria-label="Sections">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className="tab" aria-current={active(t.href) ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
      <span className="tab soon" aria-disabled="true">
        Shop
      </span>
    </nav>
  );
}
