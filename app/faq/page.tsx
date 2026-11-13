import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { Icon } from "../components/Icon";
import { FaqAnswer, faqAnswerText, faqLinks } from "../components/FaqAnswer";
import { faq } from "../lib/faq";
import { CtaBand, PageBand } from "../components/PageBand";
import { pageMetadata } from "../../i18n/metadata";

export function generateMetadata() {
  return pageMetadata("faq.meta");
}

/**
 * Public FAQ. Questions and their order come from app/lib/faq.ts, the text
 * from locales/<locale>/faq.json. Layout: dark band (intro + topic pills) →
 * topic list (sticky on wide screens) next to one accordion per topic →
 * "still have a question?" on the band.
 * Answers are native <details>, so the page works without JavaScript and
 * every question can be linked to (#<topic>-<question>).
 */
export default async function FaqPage() {
  const t = await getTranslations("faq");
  const tc = await getTranslations("common");

  // FAQPage structured data, so search engines can show the answers.
  const entries = await Promise.all(
    faq.flatMap((s) =>
      s.items.map(async (item) => ({
        "@type": "Question", // i18n-ignore -- schema.org type
        name: t(`sections.${s.id}.items.${item.id}.q`),
        acceptedAnswer: { "@type": "Answer", // i18n-ignore -- schema.org type
           text: await faqAnswerText(s.id, item) },
      })),
    ),
  );
  // i18n-ignore -- schema.org type
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: entries }).replace(
    /</g,
    "\\u003c",
  );

  return (
    <>
      <SiteHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <main id="main">
        <PageBand center eyebrow={t("hero.eyebrow")} title={t("hero.title")} lead={t.rich("hero.intro", faqLinks)}>
          <nav aria-label={t("topics")}>
            <ul className="band-pills">
              {faq.map((s) => (
                <li key={s.id}>
                  <a className="band-pill" href={`#${s.id}`}>
                    <Icon name={s.icon} size={15} />
                    <span>{t(`sections.${s.id}.title`)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </PageBand>

        <section className="section-sm">
          <div className="wrap faq-layout">
            <nav className="faq-topics" aria-labelledby="faq-topics-title">
              <h2 id="faq-topics-title" className="faq-topics-title">
                {t("topics")}
              </h2>
              <ul>
                {faq.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`}>
                      <Icon name={s.icon} size={16} />
                      <span>{t(`sections.${s.id}.title`)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="faq-sections">
              {faq.map((s) => (
                <section key={s.id} id={s.id} className="faq-section" aria-labelledby={`${s.id}-title`}>
                  <div className="faq-section-hd">
                    <span className="icon-tile icon-tile-sm" aria-hidden="true">
                      <Icon name={s.icon} size={18} />
                    </span>
                    <h2 id={`${s.id}-title`} className="h-card">
                      {t(`sections.${s.id}.title`)}
                    </h2>
                    <span className="small muted">{t("count", { n: s.items.length })}</span>
                  </div>
                  {s.items.map((item) => (
                    <details key={item.id} id={`${s.id}-${item.id}`} className="acc faq-item">
                      <summary>
                        <span>{t(`sections.${s.id}.items.${item.id}.q`)}</span>
                      </summary>
                      <div className="acc-body prose">
                        <FaqAnswer section={s.id} item={item} />
                      </div>
                    </details>
                  ))}
                </section>
              ))}

              <div className="signoff">
                <Icon name="info" size={20} />
                <div className="small">{tc("medicalDisclaimer")}</div>
              </div>
            </div>
          </div>
        </section>

        <CtaBand id="faq-cta" title={t("cta.title")} body={t("cta.body")}>
          <Link className="btn btn-lg band-btn" href="/sign-up">
            {tc("nav.startTrial")}
            <Icon name="arrow-right" size={16} />
          </Link>
          <Link className="btn btn-lg band-btn-ghost" href="/contact">
            {t("cta.contact")}
          </Link>
        </CtaBand>
      </main>

      <Footer />
    </>
  );
}
