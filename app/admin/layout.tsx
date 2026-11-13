import { getTranslations } from "next-intl/server";
import { requirePagePermission } from "../../src/lib/authz";
import { BackOfficeShell } from "../components/backoffice/BackOfficeShell";

const TABS = [
  { key: "overview", icon: "home", href: "/admin" },
  { key: "clinicians", icon: "stethoscope", href: "/admin/clinicians" },
  { key: "patients", icon: "users", href: "/admin/patients" },
  { key: "content", icon: "book-open", href: "/admin/content" },
  { key: "analytics", icon: "bar-chart", href: "/admin/analytics" },
  { key: "finance", icon: "credit", href: "/admin/finance" },
  { key: "compliance", icon: "shield", href: "/admin/compliance" },
  { key: "users", icon: "user", href: "/admin/users" },
] as const;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requirePagePermission("users:read");
  const t = await getTranslations("backoffice");

  return (
    <BackOfficeShell
      heading={t("admin.heading")}
      welcome={t("admin.welcome", { name: actor.fullName })}
      intro={t("admin.intro")}
      userName={actor.fullName}
      backLabel={t("common.backToSite")}
      signOutLabel={t("common.signOut")}
      menuLabel={t("common.menu")}
      tabsLabel={t("common.tabsLabel")}
      tabs={TABS.map((tab) => ({ href: tab.href, icon: tab.icon, label: t(`admin.tabs.${tab.key}`) }))}
    >
      {children}
    </BackOfficeShell>
  );
}
