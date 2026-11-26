import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { auth } from "@clerk/nextjs/server";
import { requirePagePermission } from "../../src/lib/authz";
import { requireActiveSubscription } from "../../lib/billing/require-active-subscription";
import { getBillingStatus } from "../../lib/billing/trial-subscription.service";
import { trialDaysLeft } from "../../lib/billing/trial";
import { getLastSeenAt, isReturningAfterAbsence, touchLastSeen } from "../../src/lib/patient-activity";
import { getOrCreatePatientIdentity } from "../../src/lib/patient-identity";
import { getOnboardingProgress, nextOnboardingPath } from "../onboarding/data";
import { AppShell } from "./components/AppShell";
import { TrialBanner } from "./components/TrialBanner";
import { getShellData } from "./shell-data";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  await requirePagePermission("self:programme");
  await requireActiveSubscription();

  const progress = await getOnboardingProgress();
  const next = nextOnboardingPath(progress);
  if (next !== "/dashboard") redirect(next);

  // After more than a week away, a short welcome-back screen comes first. It
  // lives outside /dashboard so this layout doesn't redirect to itself; its
  // button records the visit, so it shows once per absence.
  const { patientProfileId } = await getOrCreatePatientIdentity();
  const lastSeenAt = await getLastSeenAt(patientProfileId);
  if (isReturningAfterAbsence(lastSeenAt)) redirect("/welcome-back");
  await touchLastSeen(patientProfileId, lastSeenAt);

  const data = await getShellData();
  const tProgramme = await getTranslations("programme");

  // Free trial with no card yet: remind on every page until a card is added.
  const { userId } = await auth();
  const billing = userId ? await getBillingStatus(userId) : null;
  let banner = null;
  if (billing?.status === "trialing" && !billing.card && billing.trialEnd) {
    const format = await getFormatter();
    banner = <TrialBanner ends={format.dateTime(billing.trialEnd, { day: "numeric", month: "long" })} daysLeft={trialDaysLeft(billing.trialEnd)} />;
  }

  return (
    // Sidebar (Stage card, programme nav, settings, sign out) + top bar
    // (page title, language, Help, Scan) around every patient page.
    <AppShell data={data} stageName={tProgramme(`stages.${data.stageNum}.name`)} banner={banner}>
      {children}
    </AppShell>
  );
}
