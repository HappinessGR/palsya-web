"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";

function StaffSignInLoading() {
  const t = useTranslations("auth");
  return <p className="muted">{t("loading")}</p>;
}

// Clerk Elements' virtual routing reads a browser-only store with no server
// snapshot, so server-rendering it throws (same as app/login/AuthTabsClient).
export const StaffSignInClient = dynamic(() => import("./StaffSignIn").then((m) => m.StaffSignIn), {
  ssr: false,
  loading: () => <StaffSignInLoading />,
});
