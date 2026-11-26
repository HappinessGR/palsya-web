import { getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { AuthSidePanel } from "../components/AuthSidePanel";
import { redirectSignedInToDashboard } from "../../src/lib/authz";
import { pageMetadata } from "../../i18n/metadata";
import { StaffSignInClient } from "./StaffSignInClient";

export async function generateMetadata() {
  return pageMetadata("auth.staff.meta");
}

/**
 * Sign-in for clinicians and admins, linked from the footer so the public
 * "Log in" can speak to patients only. It is the same Clerk sign-in: the role
 * still comes from users.role, and /auth/continue sends every account (a
 * patient too) to its own dashboard.
 */
export default async function StaffSignInPage() {
  await redirectSignedInToDashboard();
  const t = await getTranslations("auth.staff");

  return (
    <>
      <SiteHeader />
      <div className="auth-wrap">
        <AuthSidePanel title={t("side.title")} points={[t("side.points.patients"), t("side.points.invite")]} />
        <div className="auth-main">
          <div className="auth-card">
            <StaffSignInClient />
          </div>
        </div>
      </div>
    </>
  );
}
