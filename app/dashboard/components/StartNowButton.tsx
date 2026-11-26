"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

/** Ends the free trial and starts the paid plan today (POST /api/billing/start-now). */
export function StartNowButton() {
  const t = useTranslations("dashboard.locked");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/start-now", { method: "POST" });
      const body = (await res.json()) as { status?: string; error?: string };
      if (res.ok && body.status === "active") {
        router.refresh();
        return;
      }
      if (res.ok) setError(t("paymentNeedsAction"));
      else if (body.error === "subscription_reset") router.refresh();
      else setError(t("startNowError"));
    } catch {
      setError(t("startNowError"));
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="btn" onClick={go} disabled={busy}>
        {busy ? t("starting") : t("startNow")}
      </button>
      {error && (
        <p className="err small" role="alert" style={{ marginTop: 8, flexBasis: "100%" }}>
          {error}
        </p>
      )}
    </>
  );
}
