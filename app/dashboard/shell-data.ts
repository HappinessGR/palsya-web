import { cache } from "react";
import { currentUser } from "@clerk/nextjs/server";
import { db } from "../../src/db";
import { daysBetween, today } from "../../src/lib/assessment";
import { clampStage } from "../lib/programme";
import { ALL_FEATURES, getEntitlements, type Feature } from "../../lib/billing/entitlements";

export interface ShellData {
  name: string;
  stageNum: number;
  /** Programme day, counted from the day the subscription (trial) started — legacy P.store.programDay(). */
  programDay: number;
  plan: "trial" | "subscriber";
  /** Features the patient's plan doesn't include: their sidebar links are greyed out with a lock. */
  locked: Feature[];
}

/**
 * What the sidebar's Stage card and account block need. Cached per request so
 * the layout and the page can both call it without a second round trip.
 */
export const getShellData = cache(async (): Promise<ShellData> => {
  const user = await currentUser();
  const name =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
    user?.primaryEmailAddress?.emailAddress ||
    "";
  if (!user) return { name, stageNum: 1, programDay: 1, plan: "subscriber", locked: [] };

  const [row, sub, ent] = await Promise.all([
    db.query.users.findFirst({ where: { clerkUserId: user.id }, with: { patientProfile: true } }),
    db.query.subscriptions.findFirst({ where: { clerkUserId: user.id } }),
    getEntitlements(user.id),
  ]);
  const locked = ALL_FEATURES.filter((f) => !ent.features.includes(f));
  // A plan without included calls (App) shows Consultations greyed out too.
  if (ent.consults.included === 0 && !locked.includes("consults")) locked.push("consults");

  const started = sub?.createdAt ?? row?.patientProfile?.createdAt ?? null;
  const programDay = started ? daysBetween(started.toISOString().slice(0, 10), today()) + 1 : 1;

  return {
    name: row?.fullName || name,
    stageNum: clampStage(row?.patientProfile?.phase ?? 1),
    programDay: Math.max(1, programDay),
    plan: sub?.status === "trialing" ? "trial" : "subscriber",
    locked,
  };
});
