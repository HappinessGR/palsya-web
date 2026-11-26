import { getTranslations } from "next-intl/server";
import { pageMetadata } from "../../../i18n/metadata";
import { db } from "../../../src/db";
import { requirePagePermission } from "../../../src/lib/authz";
import { listPatientConsultations, nowMs, type ConsultationStatus } from "../../../src/lib/consultations";
import { Icon } from "../../components/Icon";
import { LocalDateTime } from "../../components/LocalDateTime";
import { BookCallForm, ConsultActions } from "./ConsultForms";
import { getEntitlements } from "../../../lib/billing/entitlements";
import { ConsultsLocked } from "../components/LockedFeature";
import "../../../styles/appSupport.css";

export function generateMetadata() {
  return pageMetadata("appSupport.consults.meta");
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** The clinician on patient_profiles.assigned_clinician_id, if any. */
async function getAssignedClinician(userId: string) {
  const row = await db.query.users.findFirst({
    where: { id: userId },
    with: { patientProfile: { with: { assignedClinician: { with: { staffProfile: true } } } } },
  });
  const c = row?.patientProfile?.assignedClinician;
  if (!c || c.deletedAt || c.status === "suspended") return null;
  return { name: c.fullName, title: c.staffProfile?.title ?? null, institution: c.staffProfile?.institution ?? null };
}

const BADGE: Record<ConsultationStatus | "completed", string> = {
  requested: "badge-warn",
  confirmed: "badge-ok",
  reschedule_proposed: "badge-info",
  declined: "badge-alert",
  cancelled: "badge-outline",
  completed: "badge-brand",
};

/**
 * Consultations: the patient's assigned clinician, a form to ask them for a
 * call, and every call with its state. The clinician accepts, declines or
 * proposes another time from the clinician portal (src/lib/consultations.ts).
 */
export default async function ConsultsPage() {
  const actor = await requirePagePermission("self:programme");
  const t = await getTranslations("appSupport.consults");
  const tShell = await getTranslations("dashboard.shell");
  const tLocked = await getTranslations("dashboard.locked");
  const [clinician, consultations, ent] = await Promise.all([
    getAssignedClinician(actor.userId),
    listPatientConsultations(actor),
    getEntitlements(actor.clerkUserId),
  ]);
  // Calls are part of Guided/Supported, up to the number the plan includes (lib/billing/entitlements.ts).
  const canBook = ent.features.includes("consults") && ent.consults.remaining > 0;

  const now = nowMs();
  const isPast = (c: { scheduledAt: Date }) => c.scheduledAt.getTime() <= now;
  const completed = consultations.filter((c) => c.status === "confirmed" && isPast(c)).length;
  const booked = consultations.filter((c) => c.status === "confirmed" && !isPast(c)).length;
  // Upcoming and waiting first, then the history, newest first.
  const open = consultations.filter((c) => !isPast(c) && c.status !== "declined" && c.status !== "cancelled");
  const history = consultations.filter((c) => !open.includes(c)).reverse();

  return (
    <div className="page">
      <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 16, marginBottom: "var(--s-6)" }}>
        <div>
          <h2 className="display" style={{ fontSize: "var(--t-3xl)" }}>
            {tShell("nav.consults")}
          </h2>
          <p className="muted" style={{ marginTop: 6, maxWidth: "64ch" }}>
            {t("pageSub")}
          </p>
        </div>
        {clinician && canBook && (
          <div className="row-wrap">
            <a className="btn btn-sm" href="#book">
              <Icon name="calendar" size={15} />
              {t("bookACall")}
            </a>
          </div>
        )}
      </div>

      <div className="grid g2" style={{ marginBottom: "var(--s-6)" }}>
        <div className="stat">
          <div className="stat-n">{completed}</div>
          <div className="stat-l">{t("completed")}</div>
        </div>
        <div className="stat">
          <div className="stat-n">{booked}</div>
          <div className="stat-l">{t("booked")}</div>
        </div>
      </div>

      <h3 className="h-card">{t("yourClinician")}</h3>
      <div className="card card-pad-lg" style={{ marginTop: "var(--s-4)", marginBottom: "var(--s-6)" }}>
        {clinician ? (
          <div className="row" style={{ gap: 14 }}>
            <div className="avatar avatar-lg" aria-hidden="true">
              {initials(clinician.name)}
            </div>
            <div>
              <div className="strong">{clinician.name}</div>
              {(clinician.title || clinician.institution) && (
                <div className="small muted">{[clinician.title, clinician.institution].filter(Boolean).join(" · ")}</div>
              )}
            </div>
          </div>
        ) : (
          <div className="row" style={{ gap: 14 }}>
            <div className="avatar avatar-soft avatar-lg" aria-hidden="true">
              <Icon name="stethoscope" size={20} />
            </div>
            <div>
              <div className="strong">{t("noClinician")}</div>
              <div className="small muted">{t("noClinicianBody")}</div>
            </div>
          </div>
        )}
      </div>

      <h3 className="h-card" id="book">
        {t("bookACall")}
      </h3>
      <div className="card card-pad-lg" style={{ marginTop: "var(--s-4)", marginBottom: "var(--s-6)" }}>
        {!canBook ? (
          <ConsultsLocked ent={ent} />
        ) : clinician ? (
          <>
            <p className="small muted" style={{ marginBottom: 14, maxWidth: "64ch" }}>
              {t("form.intro", { name: clinician.name })}
            </p>
            <p className="small" style={{ marginBottom: 14 }}>
              {tLocked("consultsRemaining", { remaining: ent.consults.remaining, included: ent.consults.included })}
            </p>
            <BookCallForm />
          </>
        ) : (
          <p className="small muted">{t("bookingNeedsClinician")}</p>
        )}
      </div>

      <h3 className="h-card">{t("yourCalls")}</h3>
      <div className="card card-pad-lg" style={{ marginTop: "var(--s-4)" }}>
        {consultations.length === 0 ? (
          <div className="empty">
            <Icon name="video" size={30} />
            <p className="strong">{t("noneYet")}</p>
            <p className="small muted" style={{ maxWidth: "44ch", marginInline: "auto" }}>
              {t("mostPeopleWrong")}
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            {[...open, ...history].map((c) => {
              const status = c.status === "confirmed" && isPast(c) ? "completed" : c.status;
              const actionable = open.includes(c);
              return (
                <div key={c.id} className="consult-row">
                  <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
                    <div className="strong">
                      <LocalDateTime iso={c.scheduledAt.toISOString()} />
                    </div>
                    <span className={`badge ${BADGE[status]}`}>{t(`status.${status}`)}</span>
                  </div>
                  <div className="small muted">{t("withClinician", { name: c.clinicianName })}</div>
                  {c.status === "reschedule_proposed" && actionable && <p className="small">{t("rescheduleExplain")}</p>}
                  {c.clinicianNote && (
                    <p className="small">
                      <span className="muted">{t("clinicianSaid")}</span> {c.clinicianNote}
                    </p>
                  )}
                  {c.patientNote && (
                    <p className="small">
                      <span className="muted">{t("youSaid")}</span> {c.patientNote}
                    </p>
                  )}
                  {actionable && (
                    <div style={{ marginTop: 8 }}>
                      <ConsultActions consultationId={c.id} canAccept={c.status === "reschedule_proposed"} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
