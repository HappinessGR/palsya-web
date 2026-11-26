"use client";

import { useTranslations } from "next-intl";
import { SignInForm } from "../components/auth/SignInForm";

// Staff accounts are created by an admin invitation, so there is no sign-up
// link and no Google/Apple buttons here.
export function StaffSignIn() {
  const t = useTranslations("auth.staff");
  return (
    <SignInForm
      routing="virtual"
      showSso={false}
      intro={
        <>
          <h1 className="display" style={{ fontSize: "var(--t-3xl)" }}>
            {t("title")}
          </h1>
          <p className="muted" style={{ marginTop: 8 }}>
            {t("intro")}
          </p>
        </>
      }
    />
  );
}
