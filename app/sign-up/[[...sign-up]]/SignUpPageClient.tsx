"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SiteHeader } from "../../components/SiteHeader";
import { SelectedPlanCard } from "../../components/auth/SelectedPlanCard";
import { SignUpForm } from "../../components/auth/SignUpForm";

/** `side` and `compact` are the server-rendered welcome panel shared with /login. */
export function SignUpPageClient({ side, compact }: { side: ReactNode; compact: ReactNode }) {
  const t = useTranslations("auth.signUp");

  return (
    <>
      <SiteHeader />
      <div className="auth-wrap">
        {side}
        <div className="auth-main">
          <div className="auth-card">
            {compact}
            <SignUpForm
              intro={
                <>
                  <h1 className="display" style={{ fontSize: "var(--t-3xl)" }}>
                    {t("title")}
                  </h1>
                  <p className="muted" style={{ marginTop: 8 }}>
                    {t.rich("haveAccount", { link: (chunks) => <Link href="/sign-in">{chunks}</Link> })}
                  </p>

                  <Suspense fallback={null}>
                    <SelectedPlanCard />
                  </Suspense>
                </>
              }
              footnote={
                <p className="small muted center" style={{ marginTop: 14 }}>
                  {t("footnote")}
                </p>
              }
            />
          </div>
        </div>
      </div>
    </>
  );
}
