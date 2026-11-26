"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { SiteHeader } from "../../components/SiteHeader";

/**
 * Clerk's post-sign-up fallback redirect (NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL)
 * lands here with an active session already set. Starts the cardless trial for
 * the plan the patient picked on the pricing page, then continues to
 * /onboarding (account setup -> assessment -> phase -> preferences ->
 * consent), which itself redirects to /dashboard once complete.
 */
export function StartingTrialClient() {
  const t = useTranslations("auth.startingTrial");
  const router = useRouter();
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  const [planId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem("selectedPlan");
    } catch {
      // Private browsing / storage disabled: the API falls back to the default plan.
      return null;
    }
  });

  const start = useCallback(async () => {
    try {
      const res = await fetch("/api/billing/start-trial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      if (!res.ok) throw new Error(`start-trial ${res.status}`);
      try {
        sessionStorage.removeItem("selectedPlan");
      } catch {
        // ignore
      }
      router.replace("/onboarding");
    } catch {
      setFailed(true);
    }
  }, [planId, router]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  return (
    <>
      <SiteHeader />
      <div className="page center" style={{ paddingTop: "var(--s-9)" }}>
        {failed ? (
          <div role="alert" style={{ maxWidth: "44ch", marginInline: "auto" }}>
            <p className="strong">{t("errorTitle")}</p>
            <p className="muted" style={{ marginTop: 8 }}>
              {t("errorBody")}
            </p>
            <button
              type="button"
              className="btn"
              style={{ marginTop: 18 }}
              onClick={() => {
                setFailed(false);
                void start();
              }}
            >
              {t("retry")}
            </button>
          </div>
        ) : (
          <p className="muted">{t("message")}</p>
        )}
      </div>
    </>
  );
}
