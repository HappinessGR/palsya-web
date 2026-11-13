import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { Icon } from "../components/Icon";
import { clinic, clinicJsonLd } from "../lib/clinic";
import { pageMetadata } from "../../i18n/metadata";
import type { Locale } from "../../i18n/config";
import { ContactForm } from "./ContactForm";

export function generateMetadata() {
  return pageMetadata("contact.meta");
}

/**
 * Contact page for Palsya. All clinic data comes from app/lib/clinic.ts.
 * Layout: dark band (intro, free-trial button, social links | form) →
 * contact cards (phone, email).
 */
export default async function ContactPage() {
  const t = await getTranslations("contact");
  const tc = await getTranslations("common");
  const locale = (await getLocale()) as Locale;

  // JSON-LD inside <script>: escape "<" so the data can never close the tag.
  const jsonLd = JSON.stringify(clinicJsonLd()).replace(/</g, "\\u003c");

  return (
    <>
      <SiteHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <main id="main" className="contact-page">
        <section className="contact-band">
          <div className="wrap contact-band-grid">
            <div className="contact-intro">
              <p className="contact-eyebrow">{t("hero.eyebrow")}</p>
              <h1 className="contact-h1">{clinic.name}</h1>
              <p className="contact-lead">{t("hero.intro")}</p>
              <p>{t("hero.help")}</p>

              <div className="contact-book">
                <Link className="btn btn-lg contact-submit" href="/sign-up">
                  {tc("nav.startTrial")}
                  <Icon name="arrow-right" size={18} />
                </Link>
              </div>

              <h2 className="contact-subtitle">{t("social.title")}</h2>
              <ul className="contact-social">
                {clinic.social.map((s) => (
                  <li key={s.id}>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={t(`social.${s.id}`)}>
                        <Icon name={s.id} size={22} />
                      </a>
                    ) : (
                      <span role="img" aria-label={t(`social.${s.id}`)}>
                        <Icon name={s.id} size={22} />
                      </span>
                    )}
                  </li>
                ))}
              </ul>

              <div className="contact-urgent">
                <Icon name="alert" size={20} />
                <div>
                  <b>{t("urgent.strong")}</b> {t("urgent.body")}
                </div>
              </div>
            </div>

            <ContactForm lang={locale} />
          </div>
        </section>

        <section className="section-sm" aria-labelledby="c-details">
          <div className="wrap">
            <h2 className="contact-section-title" id="c-details">
              {t("cards.title")}
            </h2>
            <div className="grid g2 contact-cards">
              <div className="card card-pad-lg">
                <div className="icon-tile icon-tile-sm">
                  <Icon name="phone" size={18} />
                </div>
                <h3 className="card-title contact-card-title">{t("cards.phone.title")}</h3>
                <a
                  className="contact-card-link"
                  href={`tel:${clinic.phone.tel}`}
                  aria-label={t("cards.phone.call", { phone: clinic.phone.display })}
                >
                  {clinic.phone.display}
                </a>
                <p className="small muted">{t("cards.phone.hint")}</p>
              </div>

              <div className="card card-pad-lg">
                <div className="icon-tile icon-tile-sm">
                  <Icon name="mail" size={18} />
                </div>
                <h3 className="card-title contact-card-title">{t("cards.email.title")}</h3>
                <a
                  className="contact-card-link"
                  href={`mailto:${clinic.email}`}
                  aria-label={t("cards.email.send", { email: clinic.email })}
                >
                  {clinic.email}
                </a>
                <p className="small muted">{t("cards.email.hint")}</p>
              </div>
            </div>
          </div>
        </section>

      </main>

      <Footer />
    </>
  );
}
