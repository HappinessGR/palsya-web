import { getTranslations } from "next-intl/server";
import { Icon } from "./Icon";
import { testimonials } from "../lib/content";

// The testimonial shown on the welcome panel (a verified patient, see content.ts).
const QUOTE_ID = "aisling";

/**
 * /login's side panel: a warm welcome for patients, both those coming back and
 * those arriving for the first time. Styles are the `.welcome-*` rules in
 * styles/auth.css. Hidden below 900px, where <LoginWelcomeCompact> takes over.
 */
export async function LoginWelcomePanel() {
  const t = await getTranslations("auth.login.welcome");
  const tc = await getTranslations("common");
  const tl = await getTranslations("landing.testimonials");
  const ts = await getTranslations("stories.testimonials");
  const quote = testimonials.find((x) => x.id === QUOTE_ID);

  return (
    <div className="auth-side welcome-side">
      <div>
        <span className="welcome-pill">
          <Icon name="smile" size={15} />
          {t("eyebrow")}
        </span>
        <h2 className="display welcome-title">{t("title")}</h2>
        <p className="welcome-lead">{t("lead")}</p>
      </div>

      <div className="welcome-paths">
        <div className="welcome-path">
          <span className="welcome-path-icon" aria-hidden="true">
            <Icon name="rotate-ccw" size={19} />
          </span>
          <div>
            <h3 className="welcome-path-title">{t("returning.title")}</h3>
            <p className="welcome-path-body">{t("returning.body")}</p>
          </div>
        </div>
        <div className="welcome-path welcome-path-warm">
          <span className="welcome-path-icon" aria-hidden="true">
            <Icon name="sparkle" size={19} />
          </span>
          <div>
            <h3 className="welcome-path-title">{t("new.title")}</h3>
            <p className="welcome-path-body">{t("new.body")}</p>
          </div>
        </div>
      </div>

      {quote && (
        <figure className="welcome-quote" aria-label={t("quoteLabel")}>
          <blockquote className="quote">{tl("quote", { quote: ts(`${quote.id}.quote`) })}</blockquote>
          <figcaption className="welcome-quote-who">
            <b>{quote.who}</b> · {ts(`${quote.id}.ctx`)}
          </figcaption>
        </figure>
      )}

      <div className="welcome-trust">
        <span>
          <Icon name="shield" size={14} />
          {tc("footer.trust.gdpr")}
        </span>
        <span>
          <Icon name="lock" size={14} />
          {tc("footer.trust.eu")}
        </span>
      </div>
    </div>
  );
}

/** The same welcome, in one short block above the form on phones. */
export async function LoginWelcomeCompact() {
  const t = await getTranslations("auth.login.welcome");
  return (
    <div className="welcome-compact">
      <span className="welcome-pill">
        <Icon name="smile" size={15} />
        {t("eyebrow")}
      </span>
      <p className="welcome-compact-title display">{t("title")}</p>
      <p className="welcome-compact-lead">{t("compactLead")}</p>
    </div>
  );
}
