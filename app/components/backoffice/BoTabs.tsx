"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { Icon } from "../Icon";

export type BoTab = { href: string; label: string; icon: string };

/**
 * The back-office navigation bar: one pill per section, laid out in a row
 * that scrolls sideways on narrow screens. The first tab is the area's root
 * and matches exactly; every other tab also stays on for its sub-pages
 * (e.g. /clinician/patients/<id> keeps "Patients" selected).
 */
export function BoTabs({ tabs, label }: { tabs: BoTab[]; label: string }) {
  const pathname = usePathname();
  const root = tabs[0]?.href;
  const isOn = (href: string) => (href === root ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav className="bo-nav" aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.href} className="bo-nav-link" href={tab.href} aria-current={isOn(tab.href) ? "page" : undefined}>
          <Icon name={tab.icon} size={17} />
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** The welcome line with the signed-in person's name; shown on the area's first page only. */
export function BoWelcome({ home, title, intro }: { home: string; title: string; intro: string }) {
  const pathname = usePathname();
  if (pathname.replace(/\/$/, "") !== home) return null;
  return (
    <div className="greet">
      <h2>{title}</h2>
      <p>{intro}</p>
    </div>
  );
}

export function BoSignOut({ label }: { label: string }) {
  return (
    <SignOutButton redirectUrl="/">
      <button type="button" className="btn btn-sm btn-quiet">
        <Icon name="log-out" size={16} />
        <span className="hide-sm">{label}</span>
      </button>
    </SignOutButton>
  );
}
