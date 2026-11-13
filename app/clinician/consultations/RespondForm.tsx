"use client";

import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { LocalDateTimeInput } from "../../components/LocalDateTime";
import { respondAction, type RespondActionState } from "./actions";

const IDLE: RespondActionState = { status: "idle" };
const NOTE_MAX = 1000;

/**
 * The clinician's answer to one consultation: accept it as asked, decline it,
 * or propose another time. The message goes to the patient with a decline or
 * a new time. `canAccept` is false once a call is already confirmed.
 */
export function RespondForm({ consultationId, canAccept }: { consultationId: string; canAccept: boolean }) {
  const t = useTranslations("backoffice.clinician.consultations");
  const [state, formAction, pending] = useActionState(respondAction.bind(null, consultationId), IDLE);
  const whenId = useId();
  const noteId = useId();

  return (
    <form action={formAction}>
      {canAccept && (
        <button type="submit" name="intent" value="accept" className="btn btn-sm" disabled={pending}>
          {t("respond.accept")}
        </button>
      )}
      <details style={{ marginTop: canAccept ? 10 : 0 }}>
        <summary className="small strong" style={{ cursor: "pointer" }}>
          {t("respond.other")}
        </summary>
        <div className="field" style={{ marginTop: 10 }}>
          <label className="label" htmlFor={noteId}>
            {t("respond.note")}
          </label>
          <textarea id={noteId} name="note" className="textarea" maxLength={NOTE_MAX} placeholder={t("respond.notePlaceholder")} />
        </div>
        <div className="field" style={{ marginTop: 10 }}>
          <label className="label" htmlFor={whenId}>
            {t("respond.newTime")}
          </label>
          <LocalDateTimeInput id={whenId} name="when" />
          <p className="hint">{t("respond.newTimeHint")}</p>
        </div>
        <div className="row-wrap" style={{ marginTop: 10 }}>
          <button type="submit" name="intent" value="reschedule" className="btn btn-sm btn-ghost" disabled={pending}>
            {t("respond.reschedule")}
          </button>
          <button type="submit" name="intent" value="decline" className="btn btn-sm btn-ghost" disabled={pending}>
            {t("respond.decline")}
          </button>
        </div>
      </details>
      {state.status === "error" && (
        <p className="err" role="alert">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  );
}
