import { getTranslations } from "next-intl/server";
import { requirePagePermission } from "../../src/lib/authz";
import { BackOfficeShell } from "../components/backoffice/BackOfficeShell";

// Same structure as the admin back office (app/admin/layout.tsx), scoped to
// the clinician's own patients — no Finance or Compliance tabs.
const TABS = [
  { key: "overview", icon: "home", href: "/clinician" },
  { key: "patients", icon: "users", href: "/clinician/patients" },
  { key: "review", icon: "flag", href: "/clinician/review" },
  { key: "consultations", icon: "video", href: "/clinician/consultations" },
  { key: "content", icon: "book-open", href: "/clinician/content" },
  { key: "analytics", icon: "bar-chart", href: "/clinician/analytics" },
] as const;

export default async function ClinicianLayout({ children }: LayoutProps<"/clinician">) {
  const actor = await requirePagePermission("patients:assigned:read");
  const t = await getTranslations("backoffice");

  return (
    <BackOfficeShell
      heading={t("clinician.heading")}
      welcome={t("clinician.welcome", { name: actor.fullName })}
      intro={t("clinician.intro")}
      userName={actor.fullName}
      backLabel={t("common.backToSite")}
      signOutLabel={t("common.signOut")}
      menuLabel={t("common.menu")}
      tabsLabel={t("common.tabsLabel")}
      tabs={TABS.map((tab) => ({ href: tab.href, icon: tab.icon, label: t(`clinician.tabs.${tab.key}`) }))}
    >
      {children}
    </BackOfficeShell>
  );
}
