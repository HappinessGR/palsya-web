"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { BrandMark } from "../BrandMark";
import { Icon } from "../Icon";
import { LanguageSwitcher } from "../LanguageSwitcher";
import "../../../styles/appSupport.css";
import "../../../styles/backoffice.css";

export type BoTab = { href: string; label: string; icon: string };

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/**
 * Page frame shared by the admin back office and the clinician portal: the
 * patient app's frame (app/dashboard/components/AppShell.tsx) with the
 * area's sections listed down the sidebar, the signed-in person and sign out
 * at its foot, and a top bar carrying the current section's name. Below
 * 1000px the sidebar becomes a drawer opened from the top bar's menu button.
 * The area's first page opens with a welcome line carrying the person's name.
 */
export function BackOfficeShell({
  heading,
  welcome,
  intro,
  userName,
  backLabel,
  signOutLabel,
  menuLabel,
  tabs,
  tabsLabel,
  children,
}: {
  heading: string;
  welcome: string;
  intro: string;
  userName: string;
  backLabel: string;
  signOutLabel: string;
  menuLabel: string;
  tabs: BoTab[];
  tabsLabel: string;
  children: ReactNode;
}) {
  const pathname = usePathname().replace(/\/$/, "") || "/";
  // The drawer remembers which page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (v: boolean) => setOpenOn(v ? pathname : null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenOn(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // The first tab is the area's root and matches exactly; every other tab also
  // stays on for its sub-pages (e.g. /clinician/patients/<id> keeps "Patients").
  const home = tabs[0].href;
  const isOn = (href: string) => (href === home ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  const current = tabs.find((tab) => isOn(tab.href));

  return (
    <div className="shell">
      <aside className={open ? "side open" : "side"} id="side" aria-label={heading}>
        <Link className="side-brand" href="/">
          <BrandMark size={28} />
          {/* i18n-ignore: Palsya is the product's proper name. */}
          <span className="brand-name">Palsya</span>
        </Link>

        <nav className="side-nav" aria-label={tabsLabel}>
          <div className="side-group">
            <h6>{heading}</h6>
            {tabs.map((tab) => {
              const on = isOn(tab.href);
              return (
                <Link
                  key={tab.href}
                  className={on ? "side-link on" : "side-link"}
                  href={tab.href}
                  aria-current={on ? "page" : undefined}
                  onClick={() => setOpen(false)}
                >
                  <Icon name={tab.icon} size={18} />
                  <span className="grow">{tab.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        <div className="side-foot">
          <Link className="side-link" href="/">
            <Icon name="arrow-left" size={18} />
            <span>{backLabel}</span>
          </Link>
          <div className="side-user">
            <div className="avatar avatar-soft" aria-hidden="true">
              {initials(userName)}
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="side-user-n" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {userName}
              </div>
              <div className="side-user-s">{heading}</div>
            </div>
          </div>
          <SignOutButton redirectUrl="/">
            <button type="button" className="side-link">
              <Icon name="log-out" size={18} />
              <span>{signOutLabel}</span>
            </button>
          </SignOutButton>
        </div>
      </aside>

      <div className="main">
        <div className="topbar">
          <button
            type="button"
            className="side-toggle"
            aria-label={menuLabel}
            aria-controls="side"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" size={19} />
          </button>
          <h1>{current?.label ?? heading}</h1>
          <div className="topbar-r">
            <LanguageSwitcher />
            <div className="bo-user">
              <div className="avatar avatar-soft" aria-hidden="true">
                {initials(userName)}
              </div>
              <span>{userName}</span>
            </div>
          </div>
        </div>
        <main id="main">
          <div className="page bo-page">
            {pathname === home && (
              <div className="greet">
                <h2>{welcome}</h2>
                <p>{intro}</p>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>

      {open && <div className="scrim" onClick={() => setOpen(false)} />}
    </div>
  );
}
