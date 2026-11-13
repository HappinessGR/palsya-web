import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "../BrandMark";
import { Icon } from "../Icon";
import { LanguageSwitcher } from "../LanguageSwitcher";
import { BoSignOut, BoTabs, BoWelcome, type BoTab } from "./BoTabs";
import "../../../styles/appSupport.css";
import "../../../styles/backoffice.css";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/**
 * Page frame shared by the admin back office and the clinician portal. It
 * follows the patient app's frame (app/dashboard/components/AppShell.tsx):
 * a sticky top bar with the brand, the signed-in person and sign out, but
 * with the sections as a horizontal bar instead of a sidebar. The area's
 * first page opens with a welcome line carrying the person's name.
 */
export function BackOfficeShell({
  heading,
  welcome,
  intro,
  userName,
  backLabel,
  signOutLabel,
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
  tabs: BoTab[];
  tabsLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="bo-shell">
      <header className="bo-top">
        <div className="bo-top-in">
          <Link className="side-brand" href="/">
            <BrandMark size={28} />
            {/* i18n-ignore: Palsya is the product's proper name. */}
            <span className="brand-name">Palsya</span>
          </Link>
          <span className="badge badge-brand">{heading}</span>
          <div className="topbar-r">
            <LanguageSwitcher />
            <Link className="btn btn-sm btn-quiet" href="/">
              <Icon name="arrow-left" size={16} />
              <span className="hide-sm">{backLabel}</span>
            </Link>
            <div className="bo-user">
              <div className="avatar avatar-soft" aria-hidden="true">
                {initials(userName)}
              </div>
              <span>{userName}</span>
            </div>
            <BoSignOut label={signOutLabel} />
          </div>
        </div>
        <BoTabs tabs={tabs} label={tabsLabel} />
      </header>
      <main id="main" className="page bo-page">
        <BoWelcome home={tabs[0].href} title={welcome} intro={intro} />
        {children}
      </main>
    </div>
  );
}
