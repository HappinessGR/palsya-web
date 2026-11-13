import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { pageMetadata } from "../../../i18n/metadata";
import { requirePagePermission } from "../../../src/lib/authz";
import { listClinicianConsultations, nowMs, type ClinicianConsultation, type ConsultationStatus } from "../../../src/lib/consultations";
import { Kpi, StageBadge } from "../../components/backoffice/ui";
import { LocalDateTime } from "../../components/LocalDateTime";
import { RespondForm } from "./RespondForm";

export async function generateMetadata() {
  return pageMetadata("backoffice.clinician.meta");
}

const BADGE: Record<ConsultationStatus | "completed", string> = {
  requested: "badge-warn",
  confirmed: "badge-ok",
  reschedule_proposed: "badge-info",
  declined: "badge-alert",
  cancelled: "badge-outline",
  completed: "badge-brand",
};

const HISTORY_LIMIT = 30;

/**
 * Clinician portal — Consultations: the calls patients have asked this
 * clinician for. Requests are answered here (accept, decline or propose
 * another time); confirmed calls can still be moved or declined.
 */
export default async function ClinicianConsultationsPage() {
  const actor = await requirePagePermission("patients:assigned:consultations");
  const t = await getTranslations("backoffice");
  const tp = await getTranslations("programme");
  const format = await getFormatter();
  const all = await listClinicianConsultations(actor);

  const now = nowMs();
  const isPast = (c: ClinicianConsultation) => c.scheduledAt.getTime() <= now;
  const requests = all.filter((c) => c.status === "requested");
  const upcoming = all.filter((c) => !isPast(c) && (c.status === "confirmed" || c.status === "reschedule_proposed"));
  const history = all
    .filter((c) => !requests.includes(c) && !upcoming.includes(c))
    .reverse()
    .slice(0, HISTORY_LIMIT);
  const completed = all.filter((c) => c.status === "confirmed" && isPast(c)).length;
  const n = (v: number) => format.number(v);

  const patient = (c: ClinicianConsultation) => (
    <>
      <Link href={`/clinician/patients/${c.patientProfileId}`} className="strong">
        {c.patientName}
      </Link>{" "}
      {c.stage ? <StageBadge stage={c.stage} name={tp(`stages.${c.stage}.name`)} /> : null}
    </>
  );
  const badge = (c: ClinicianConsultation) => {
    const status = c.status === "confirmed" && isPast(c) ? "completed" : c.status;
    return <span className={`badge ${BADGE[status]}`}>{t(`clinician.consultations.status.${status}`)}</span>;
  };

  return (
    <>
      <div className="bo-kpis">
        <Kpi n={n(requests.length)} label={t("clinician.consultations.kpi.requests")} />
        <Kpi n={n(upcoming.filter((c) => c.status === "confirmed").length)} label={t("clinician.consultations.kpi.upcoming")} />
        <Kpi n={n(upcoming.filter((c) => c.status === "reschedule_proposed").length)} label={t("clinician.consultations.kpi.awaitingPatient")} />
        <Kpi n={n(completed)} label={t("clinician.consultations.kpi.completed")} />
      </div>

      <div className="card card-pad-lg bo-section">
        <h3 className="h-card">{t("clinician.consultations.requests")}</h3>
        {requests.length === 0 ? (
          <p className="small muted" style={{ marginTop: 12 }}>
            {t("clinician.consultations.noRequests")}
          </p>
        ) : (
          <div className="stack-sm" style={{ marginTop: 14 }}>
            {requests.map((c) => (
              <div key={c.id} className="consult-row">
                <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
                  <div>{patient(c)}</div>
                  <div className="small strong">
                    <LocalDateTime iso={c.scheduledAt.toISOString()} />
                  </div>
                </div>
                {c.patientNote && (
                  <p className="small">
                    <span className="muted">{t("clinician.consultations.patientSaid")}</span> {c.patientNote}
                  </p>
                )}
                <div style={{ marginTop: 10 }}>
                  <RespondForm consultationId={c.id} canAccept />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card card-pad-lg bo-section">
        <h3 className="h-card">{t("clinician.consultations.upcoming")}</h3>
        {upcoming.length === 0 ? (
          <p className="small muted" style={{ marginTop: 12 }}>
            {t("clinician.consultations.noUpcoming")}
          </p>
        ) : (
          <div className="stack-sm" style={{ marginTop: 14 }}>
            {upcoming.map((c) => (
              <div key={c.id} className="consult-row">
                <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
                  <div>{patient(c)}</div>
                  <div className="row" style={{ gap: 10 }}>
                    <span className="small strong">
                      <LocalDateTime iso={c.scheduledAt.toISOString()} />
                    </span>
                    {badge(c)}
                  </div>
                </div>
                {c.patientNote && (
                  <p className="small">
                    <span className="muted">{t("clinician.consultations.patientSaid")}</span> {c.patientNote}
                  </p>
                )}
                {c.clinicianNote && (
                  <p className="small">
                    <span className="muted">{t("clinician.consultations.youSaid")}</span> {c.clinicianNote}
                  </p>
                )}
                <div style={{ marginTop: 10 }}>
                  <RespondForm consultationId={c.id} canAccept={false} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card card-pad-lg bo-section">
        <h3 className="h-card">{t("clinician.consultations.history")}</h3>
        {history.length === 0 ? (
          <p className="small muted" style={{ marginTop: 12 }}>
            {t("clinician.consultations.noHistory")}
          </p>
        ) : (
          <div className="tbl-wrap" style={{ marginTop: 14 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("clinician.consultations.col.when")}</th>
                  <th>{t("clinician.consultations.col.patient")}</th>
                  <th>{t("clinician.consultations.col.status")}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((c) => (
                  <tr key={c.id}>
                    <td className="small">
                      <LocalDateTime iso={c.scheduledAt.toISOString()} />
                    </td>
                    <td className="small">{patient(c)}</td>
                    <td>{badge(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
