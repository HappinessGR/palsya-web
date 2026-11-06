import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { Icon } from "../components/Icon";
import {
  clinic,
  clinicAddressLine,
  clinicJsonLd,
  clinicWeekday,
  dateForTime,
  dateForWeekday,
  isOpen,
} from "../lib/clinic";
import { pageMetadata } from "../../i18n/metadata";
import { localeRegions, type Locale } from "../../i18n/config";
import { ContactForm } from "./ContactForm";
import { ClinicMap } from "./ClinicMap";

export function generateMetadata() {
  return pageMetadata("contact.meta");
}

/**
 * Contact page for Palsya. All clinic data comes from app/lib/clinic.ts.
 * Layout: dark band (intro, free-trial button, social links | form) →
 * contact cards (phone, address, opening hours) → map.
 */
export default async function ContactPage() {
  const t = await getTranslations("contact");
  const tc = await getTranslations("common");
  const format = await getFormatter();
  const locale = (await getLocale()) as Locale;
  const region = localeRegions[locale];

  const today = clinicWeekday();
  const dayName = (day: number) =>
    format.dateTime(dateForWeekday(day), { weekday: "long", timeZone: "UTC" });
  const time = (hhmm: string) =>
    format.dateTime(dateForTime(hhmm), { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  const country = new Intl.DisplayNames([region], { type: "region" }).of(clinic.address.countryCode);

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
                    <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={t(`social.${s.id}`)}>
                      <Icon name={s.id} size={22} />
                    </a>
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
            <div className="grid g3 contact-cards">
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
                  <Icon name="map-pin" size={18} />
                </div>
                <h3 className="card-title contact-card-title">{t("cards.address.title")}</h3>
                <address className="contact-address">
                  <a href={clinic.mapsUrl} target="_blank" rel="noopener noreferrer" className="contact-card-link">
                    {clinic.address.street}
                    <br />
                    {clinic.address.postalCode} {clinic.address.city}
                  </a>
                  <br />
                  <span className="muted">{country}</span>
                </address>
                <p className="small muted">{t("cards.address.open")}</p>
              </div>

              <div className="card card-pad-lg">
                <div className="icon-tile icon-tile-sm">
                  <Icon name="clock" size={18} />
                </div>
                <h3 className="card-title contact-card-title">{t("cards.hours.title")}</h3>
                <dl className="contact-hours">
                  {clinic.hours.map((d) => {
                    const isToday = d.day === today;
                    return (
                      <div key={d.day} className={isToday ? "is-today" : undefined} aria-current={isToday ? "date" : undefined}>
                        <dt>
                          {dayName(d.day)}
                          {isToday && <span className="badge contact-today">{t("cards.hours.today")}</span>}
                        </dt>
                        <dd>
                          {isOpen(d)
                            ? t("cards.hours.range", { opens: time(d.opens), closes: time(d.closes) })
                            : t("cards.hours.closed")}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            </div>
          </div>
        </section>

        <section className="section-sm" aria-labelledby="c-map">
          <div className="wrap">
            <h2 className="contact-section-title" id="c-map">
              {t("map.title")}
            </h2>
            <p className="muted" style={{ marginTop: 8 }}>
              {clinicAddressLine}
            </p>
            <ClinicMap />
          </div>
        </section>

      </main>

      <Footer />
    </>
  );
}
