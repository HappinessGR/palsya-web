import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageMetadata } from "../../i18n/metadata";
import { requirePagePermission } from "../../src/lib/authz";
import { getAbsence, getLastSeenAt, isReturningAfterAbsence } from "../../src/lib/patient-activity";
import { getOrCreatePatientIdentity } from "../../src/lib/patient-identity";
import { requireActiveSubscription } from "../../lib/billing/require-active-subscription";
import { getOnboardingProgress, nextOnboardingPath } from "../onboarding/data";
import { getPatientStage } from "../dashboard/data";
import { Icon } from "../components/Icon";
import { returnToProgramme } from "./actions";

export async function generateMetadata() {
  return pageMetadata("dashboard.welcomeBack.meta");
}

/**
 * Shown once, before the dashboard, to a patient who hasn't opened the
 * programme for more than a week (app/dashboard/layout.tsx redirects here).
 * One screen, one button: acknowledge the gap warmly and move on.
 */
export default async function WelcomeBackPage() {
  const actor = await requirePagePermission("self:programme");
  await requireActiveSubscription();

  const next = nextOnboardingPath(await getOnboardingProgress());
  if (next !== "/dashboard") redirect(next);

  const { patientProfileId } = await getOrCreatePatientIdentity();
  const lastSeenAt = await getLastSeenAt(patientProfileId);
  if (!lastSeenAt || !isReturningAfterAbsence(lastSeenAt)) redirect("/dashboard");

  const [{ days, sinceSession }, stageNum, t, tProgramme] = await Promise.all([
    getAbsence(patientProfileId, lastSeenAt),
    getPatientStage(actor.clerkUserId),
    getTranslations("dashboard.welcomeBack"),
    getTranslations("programme"),
  ]);

  return (
    <main className="page" style={{ maxWidth: 560, margin: "0 auto", minHeight: "80vh", display: "grid", placeItems: "center" }}>
      <div className="card card-pad-lg center">
        <h1 className="display" style={{ fontSize: "var(--t-3xl)" }}>
          {t("title")}
        </h1>
        <p className="lead" style={{ marginTop: 14 }}>
          {t(sinceSession ? "sinceSession" : "sinceVisit", { days })} {t("keptPlace")}
        </p>
        <p style={{ marginTop: 18 }}>
          <span className={`badge badge-p${stageNum}`}>
            {t("stage", { stage: stageNum, name: tProgramme(`stages.${stageNum}.name`) })}
          </span>
        </p>
        <form action={returnToProgramme} style={{ marginTop: 28 }}>
          <button type="submit" className="btn btn-lg">
            {t("cta")}
            <Icon name="arrow-right" size={18} />
          </button>
        </form>
      </div>
    </main>
  );
}
