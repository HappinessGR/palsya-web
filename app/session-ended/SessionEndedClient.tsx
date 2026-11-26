"use client";

import { useEffect, useRef } from "react";
import { useClerk } from "@clerk/nextjs";
import { useTranslations } from "next-intl";
import { SiteHeader } from "../components/SiteHeader";

/** Ends the Clerk session (server and cookies), then shows the login page with an explanation. */
export function SessionEndedClient() {
  const t = useTranslations("auth.sessionEnded");
  const { signOut } = useClerk();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void signOut({ redirectUrl: "/login?error=session_ended" });
  }, [signOut]);

  return (
    <>
      <SiteHeader />
      <div className="auth-wrap">
        <div className="auth-main">
          <div className="auth-card" role="status">
            <p>{t("message")}</p>
          </div>
        </div>
      </div>
    </>
  );
}
