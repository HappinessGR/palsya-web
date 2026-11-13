"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "../../components/Icon";
import { LocalDateTimeInput } from "../../components/LocalDateTime";
import { requestConsultationAction, respondConsultationAction, type ConsultActionState } from "./actions";

const IDLE: ConsultActionState = { status: "idle" };
const NOTE_MAX = 1000;

/** The booking form: a time in the patient's own time zone and an optional note. */
export function BookCallForm() {
  const t = useTranslations("appSupport.consults");
  const [state, formAction, pending] = useActionState(requestConsultationAction, IDLE);

  return (
    <form action={formAction} key={state.status === "ok" ? "sent" : "form"}>
      <div className="field">
        <label className="label" htmlFor="consult-when">
          {t("form.when")}
        </label>
        <LocalDateTimeInput id="consult-when" name="when" required />
        <p className="hint">{t("form.whenHint")}</p>
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <label className="label" htmlFor="consult-note">
          {t("form.note")}
        </label>
        <textarea id="consult-note" name="note" className="textarea" maxLength={NOTE_MAX} placeholder={t("form.notePlaceholder")} />
      </div>
      {state.status === "error" && (
        <p className="err" role="alert">
          {t(`errors.${state.error}`)}
        </p>
      )}
      {state.status === "ok" && (
        <p className="small muted" role="status">
          {t("form.sent")}
        </p>
      )}
      <div style={{ marginTop: 12 }}>
        <button type="submit" className="btn" disabled={pending}>
          <Icon name="calendar" size={17} />
          {pending ? t("form.sending") : t("form.submit")}
        </button>
      </div>
    </form>
  );
}

/** "Accept new time" and "Cancel" for one consultation. */
export function ConsultActions({ consultationId, canAccept }: { consultationId: string; canAccept: boolean }) {
  const t = useTranslations("appSupport.consults");
  const [state, formAction, pending] = useActionState(respondConsultationAction.bind(null, consultationId), IDLE);

  return (
    <form action={formAction}>
      <div className="row-wrap">
        {canAccept && (
          <button type="submit" name="intent" value="accept" className="btn btn-sm" disabled={pending}>
            {t("actions.acceptNewTime")}
          </button>
        )}
        <button type="submit" name="intent" value="cancel" className="btn btn-sm btn-ghost" disabled={pending}>
          {t("actions.cancel")}
        </button>
      </div>
      {state.status === "error" && (
        <p className="err" role="alert">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  );
}
