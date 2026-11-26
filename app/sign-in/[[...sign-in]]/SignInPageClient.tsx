"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SiteHeader } from "../../components/SiteHeader";
import { SignInForm } from "../../components/auth/SignInForm";

/** `side` and `compact` are the server-rendered welcome panel shared with /login. */
export function SignInPageClient({ side, compact }: { side: ReactNode; compact: ReactNode }) {
  const t = useTranslations("auth.signIn");

  return (
    <>
      <SiteHeader />
      <div className="auth-wrap">
        {side}
        <div className="auth-main">
          <div className="auth-card">
            {compact}
            <SignInForm
              intro={
                <>
                  <h1 className="display" style={{ fontSize: "var(--t-3xl)" }}>
                    {t("title")}
                  </h1>
                  <p className="muted" style={{ marginTop: 8 }}>
                    {t.rich("newHere", { link: (chunks) => <Link href="/sign-up">{chunks}</Link> })}
                  </p>
                </>
              }
            />
          </div>
        </div>
      </div>
    </>
  );
}
