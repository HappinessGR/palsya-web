import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { getTranslations } from "next-intl/server";
import { getEntitlements, type Entitlements, type Feature } from "../../../lib/billing/entitlements";
import { Icon } from "../../components/Icon";
import { StartNowButton } from "./StartNowButton";

const ICON: Partial<Record<Feature, string>> = { scans: "camera", progress: "trending-up", consults: "video" };

/** Start now (card on file) or Add a card, for a patient still on the free trial. */
async function TrialActions({ ent }: { ent: Entitlements }) {
  const t = await getTranslations("dashboard.locked");
  return (
    <div className="row-wrap" style={{ marginTop: 18, justifyContent: "center" }}>
      {ent.hasCard ? (
        <StartNowButton />
      ) : (
        <Link className="btn" href="/dashboard/settings?tab=subscription">
          {t("addCard")}
        </Link>
      )}
      <p className="small faint" style={{ flexBasis: "100%", marginTop: 8 }}>
        {ent.hasCard ? t("startNowHint") : t("addCardHint")}
      </p>
    </div>
  );
}

/**
 * Shown instead of a page the patient's plan doesn't include (the free trial:
 * scans and progress tracking). The page's own data is never loaded.
 */
export async function LockedFeature({ feature, ent }: { feature: "scans" | "progress"; ent: Entitlements }) {
  const t = await getTranslations("dashboard.locked");
  return (
    <div className="page">
      <div className="card card-pad-lg center locked-card">
        <div className="icon-tile" style={{ marginInline: "auto" }} aria-hidden="true">
          <Icon name={ICON[feature] ?? "lock"} size={22} />
        </div>
        <span className="badge badge-outline" style={{ marginTop: 14 }}>
          <Icon name="lock" size={12} />
          {t("badge")}
        </span>
        <h2 className="h-card" style={{ marginTop: 10 }}>
          {t(`title.${feature}`)}
        </h2>
        <p className="muted" style={{ marginTop: 8, maxWidth: "52ch", marginInline: "auto" }}>
          {t(`body.${feature}`)}
        </p>
        <p className="small muted" style={{ marginTop: 12, maxWidth: "52ch", marginInline: "auto" }}>
          {t("trialIncludes")}
        </p>
        {ent.tier === "trial" && <TrialActions ent={ent} />}
      </div>
    </div>
  );
}

/**
 * For a page that needs `feature`: the LockedFeature panel when the plan
 * doesn't include it, otherwise null (render the page).
 */
export async function lockedPage(feature: "scans" | "progress") {
  const { userId } = await auth();
  if (!userId) return null; // the layout already sent signed-out visitors away
  const ent = await getEntitlements(userId);
  if (ent.features.includes(feature)) return null;
  return <LockedFeature feature={feature} ent={ent} />;
}

/** The booking card's content when the patient can't book (trial, App plan, or calls used up). */
export async function ConsultsLocked({ ent }: { ent: Entitlements }) {
  const t = await getTranslations("dashboard.locked");
  let message: string;
  let action: React.ReactNode = null;
  if (ent.tier === "trial") {
    message = t("consultsTrial");
    action = <TrialActions ent={ent} />;
  } else if (ent.consults.included === 0) {
    message = t("consultsNotIncluded");
    action = (
      <div style={{ marginTop: 14 }}>
        <Link className="btn btn-ghost" href="/dashboard/settings?tab=subscription">
          {t("changePlan")}
        </Link>
      </div>
    );
  } else {
    message = t("consultsUsed", { used: ent.consults.used, included: ent.consults.included });
  }
  const usedUp = ent.tier === "paid" && ent.consults.included > 0;
  return (
    <div className="locked-inline">
      {!usedUp && (
        <span className="badge badge-outline">
          <Icon name="lock" size={12} />
          {t("badge")}
        </span>
      )}
      <p className="muted" style={{ marginTop: usedUp ? 0 : 10, maxWidth: "60ch" }}>
        {message}
      </p>
      {action}
    </div>
  );
}
