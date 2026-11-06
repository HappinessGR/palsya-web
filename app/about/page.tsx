import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { Icon } from "../components/Icon";
import { ClinicianCard } from "../components/ClinicianCard";
import { clinic, clinicJsonLd } from "../lib/clinic";
import { clinicians, founder, founderOgImage, siteUrl } from "../lib/team";
import { pageMetadata } from "../../i18n/metadata";

export async function generateMetadata() {
  const t = await getTranslations("team");
  return pageMetadata("about.meta", undefined, {
    ...founderOgImage,
    alt: t(`people.${founder.id}.photoAlt`),
  });
}

/**
 * About: hero → our story → meet the founder (photo + bio + pull quote) →
 * our clinicians (cards from app/lib/team.ts) → call to action.
 */
export default async function AboutPage() {
  const t = await getTranslations("about");
  const tt = await getTranslations("team");
  const year = String(clinic.foundingYear); // a year, not a quantity: no digit grouping
  // i18n-ignore -- translation key path
  const p = (key: string) => `people.${founder.id}.${key}`;

  // Person (the founder) + MedicalClinic, linked by @id.
  const base = siteUrl();
  const clinicId = `${base}/#clinic`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        ...clinicJsonLd(),
        "@context": undefined,
        "@id": clinicId,
        url: base,
        founder: { "@id": `${base}/team/${founder.id}#person` },
      },
      {
        // i18n-ignore -- schema.org type
        "@type": "Person",
        "@id": `${base}/team/${founder.id}#person`,
        name: founder.name,
        jobTitle: tt(p("title")),
        description: tt(p("shortBio")),
        image: founder.photo ? `${base}${founder.photo.src}` : undefined,
        // i18n-ignore -- URL, not UI text
        url: `${base}/team/${founder.id}`,
        worksFor: { "@id": clinicId },
        knowsLanguage: founder.languages.length ? founder.languages : undefined,
        sameAs: founder.socialLinks.map((s) => s.url),
      },
    ],
  };
  const jsonLdText = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <>
      <SiteHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText }} />

      <main id="main">
        <section className="section-sm">
          <div className="wrap-read">
            <p className="eyebrow">{t("hero.eyebrow")}</p>
            <h1 className="display" style={{ fontSize: "var(--t-4xl)", marginTop: 12 }}>
              {t("hero.title")}
            </h1>
            <p className="lead" style={{ marginTop: 18 }}>
              {t("hero.intro")}
            </p>
          </div>
        </section>

        <section className="section-sm" aria-labelledby="about-story">
          <div className="wrap-read prose">
            <h2 id="about-story">{t("story.title")}</h2>
            <p>{t("story.p1")}</p>
            <p>{t("story.p2", { year })}</p>
            <p>{t("story.p3")}</p>
            <p>{t.rich("story.p4", { link: (chunks) => <Link href="/stories">{chunks}</Link> })}</p>
          </div>
        </section>

        <section className="section-sm section-tint" aria-labelledby="about-founder">
          <div className="wrap about-founder">
            {founder.photo && (
              <div className="about-founder-photo">
                <Image
                  src={founder.photo.src}
                  alt={tt(p("photoAlt"))}
                  width={founder.photo.width}
                  height={founder.photo.height}
                  sizes="(max-width: 860px) 100vw, 45vw"
                  style={{ objectPosition: founder.photo.position }}
                  preload
                />
              </div>
            )}
            <div className="about-founder-text">
              <p className="eyebrow">{t("founder.eyebrow")}</p>
              <h2 className="display h-sec" id="about-founder" style={{ marginTop: 10 }}>
                {founder.name}
              </h2>
              <p className="about-founder-title">{tt(p("title"))}</p>
              <p className="small muted" style={{ margin: "2px 0 0" }}>
                {tt(p("credentials"))}
              </p>
              <div className="prose" style={{ marginTop: 18 }}>
                {Array.from({ length: founder.fullBioParagraphs }, (_, i) => (
                  <p key={i}>{tt(p(`fullBio.p${i + 1}`))}</p>
                ))}
              </div>
              {founder.hasQuote && (
                <figure className="about-pullquote">
                  <blockquote>
                    <p>{tt(p("quote"))}</p>
                  </blockquote>
                  <figcaption>{founder.name}</figcaption>
                </figure>
              )}
            </div>
          </div>
        </section>

        <section className="section-sm" id="clinicians" aria-labelledby="about-clinicians">
          <div className="wrap">
            <h2 className="display h-sec" id="about-clinicians">
              {t("clinicians.title")}
            </h2>
            <p className="lead" style={{ marginTop: 10 }}>
              {t("clinicians.lead")}
            </p>
            <ul className="grid g3 about-clinicians" role="list">
              {clinicians.map((c) => (
                <li key={c.id}>
                  <ClinicianCard clinician={c} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section-sm section-tint" aria-labelledby="about-cta">
          <div className="wrap-mid center">
            <h2 className="display h-sec" id="about-cta">
              {t("cta.title")}
            </h2>
            <p className="lead" style={{ marginTop: 12 }}>
              {t("cta.body")}
            </p>
            <div className="about-cta-actions">
              <Link className="btn btn-lg" href="/sign-up">
                {t("cta.start")}
                <Icon name="arrow-right" size={18} />
              </Link>
              <Link className="btn btn-lg btn-ghost" href="/contact">
                {t("cta.contact")}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
