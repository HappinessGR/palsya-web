"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "../components/Icon";
import type { Locale } from "../../i18n/config";
import { sendContactAction, type ContactState } from "./actions";
import { MESSAGE_MAX, NAME_MAX, PHONE_MAX, PHONE_PATTERN } from "./shared";

/**
 * Name, email, optional phone, message and a required privacy consent.
 * The browser validates first (required, type="email", pattern); the server
 * action validates again with zod and sends the message by email.
 */
export function ContactForm({ lang }: { lang: Locale }) {
  const t = useTranslations("contact");
  const [state, formAction, pending] = useActionState<ContactState, FormData>(sendContactAction, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className="contact-form contact-sent" role="status">
        <div className="empty">
          <Icon name="check-circle" size={30} />
          <p className="strong">{t("sent.title")}</p>
          <p className="small muted">{t("sent.body")}</p>
        </div>
      </div>
    );
  }

  // React resets the form after the action runs; refill it from the returned values on error.
  const v = state.status === "error" ? state.values : null;
  const err = state.status === "error" ? state.error : null;

  return (
    <form className="contact-form" action={formAction} key={v ? JSON.stringify(v) : "new"} aria-labelledby="c-form-title">
      <h2 className="contact-form-title" id="c-form-title">
        {t("form.title")}
      </h2>
      <input type="hidden" name="lang" value={lang} />
      <div className="stack" style={{ marginTop: 20 }}>
        {err && (
          <div className="note note-warn" role="alert">
            <Icon name="alert" size={19} className="note-icon" />
            <div className="small">{t(`errors.${err}`, { max: MESSAGE_MAX })}</div>
          </div>
        )}

        <div className="field">
          <label className="label" htmlFor="c-name">
            {t("form.name")}
          </label>
          <input
            className="input"
            id="c-name"
            name="name"
            autoComplete="name"
            maxLength={NAME_MAX}
            required
            aria-invalid={err === "fill" && !v?.name.trim() ? true : undefined}
            defaultValue={v?.name}
          />
        </div>

        <div className="form-pair">
          <div className="field">
            <label className="label" htmlFor="c-email">
              {t("form.email")}
            </label>
            <input
              className="input"
              id="c-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={254}
              required
              aria-invalid={err === "email" ? true : undefined}
              defaultValue={v?.email}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="c-phone">
              {t("form.phone")} <span className="contact-optional">({t("form.optional")})</span>
            </label>
            <input
              className="input"
              id="c-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PHONE_MAX}
              pattern={PHONE_PATTERN}
              aria-invalid={err === "phone" ? true : undefined}
              defaultValue={v?.phone}
            />
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="c-msg">
            {t("form.message")}
          </label>
          <textarea
            className="textarea"
            id="c-msg"
            name="msg"
            rows={6}
            maxLength={MESSAGE_MAX}
            required
            aria-describedby="c-msg-hint"
            defaultValue={v?.msg}
          />
          <div className="hint" id="c-msg-hint">
            {t("form.messageHint")}
          </div>
        </div>

        <div className="contact-consent">
          <input
            type="checkbox"
            id="c-consent"
            name="consent"
            value="yes"
            required
            aria-invalid={err === "consent" ? true : undefined}
            defaultChecked={v?.consent}
          />
          <label htmlFor="c-consent">
            {t.rich("form.consent", {
              link: (chunks) => <Link href="/legal/privacy">{chunks}</Link>,
            })}
          </label>
        </div>

        {/* Honeypot for bots: hidden from people and assistive tech. */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
          <input name="website" tabIndex={-1} autoComplete="off" />
        </div>

        <button className="btn btn-block btn-lg contact-submit" type="submit" disabled={pending} aria-disabled={pending}>
          {pending ? t("form.sending") : t("form.submit")}
        </button>
        <p className="small mt-0 contact-form-note">{t("form.note")}</p>
      </div>
    </form>
  );
}
