"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "../../components/Icon";

const KEY = "palsya.trialBanner.hidden";
const listeners = new Set<() => void>();

function hiddenNow(): boolean {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function hide() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // Storage blocked: it just stays visible.
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * On every patient page while the free trial runs with no card on file:
 * "Your free trial ends on {date}. Add a card to continue." Hidden for the
 * rest of the browser session once dismissed, except in the last 3 days.
 */
export function TrialBanner({ ends, daysLeft }: { ends: string; daysLeft: number }) {
  const t = useTranslations("dashboard.trialBanner");
  const urgent = daysLeft <= 3;
  // Server render: always shown; the browser then applies the session's choice.
  const hidden = useSyncExternalStore(subscribe, hiddenNow, () => false);
  if (hidden && !urgent) return null;

  return (
    <div className={`trial-banner${urgent ? " trial-banner-urgent" : ""}`} role="status">
      <Icon name="credit" size={18} className="trial-banner-icon" />
      <p className="grow">
        <b>{t("title", { date: ends, days: daysLeft })}</b> {t("body")}
      </p>
      <Link className="btn btn-sm" href="/dashboard/settings?tab=subscription">
        {t("cta")}
      </Link>
      {!urgent && (
        <button type="button" className="btn-icon btn-quiet" aria-label={t("dismiss")} onClick={hide}>
          <Icon name="x" size={16} />
        </button>
      )}
    </div>
  );
}
