import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { PageBand } from "../components/PageBand";
import { ReadMore } from "../components/ReadMore";
import { stories } from "../lib/content";
import { pageMetadata } from "../../i18n/metadata";
import { localeRegions, type Locale } from "../../i18n/config";

export function generateMetadata() {
  return pageMetadata("stories.meta");
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** Lines of a story shown before "Read more". */
const STORY_LINES = 9;

/** Stories: dark band → quote cards in two columns, each opening in place with "Read more". */
export default async function StoriesPage() {
  const t = await getTranslations("stories");
  const tl = await getTranslations("landing");
  const format = await getFormatter();
  const locale = (await getLocale()) as Locale;
  const countryName = new Intl.DisplayNames([localeRegions[locale]], { type: "region" });

  return (
    <>
      <SiteHeader />

      <main id="main">
        <PageBand eyebrow={t("hero.eyebrow")} title={t("hero.title")} lead={t("hero.lead")} />

        <section className="section-sm">
          <div className="wrap story-grid">
            {stories.map((s) => (
              <article className="card card-pad-lg story-card" key={s.id}>
                <ReadMore more={tl("stages.readMore")} less={tl("stages.readLess")} lines={STORY_LINES}>
                  <div className="stack">
                    {Array.from({ length: s.paragraphs }, (_, i) => (
                      <p key={i}>{t(`items.${s.id}.p${i + 1}`)}</p>
                    ))}
                  </div>
                </ReadMore>
                <div className="story-foot">
                  <div className="avatar avatar-lg avatar-warm" aria-hidden="true">
                    {initials(s.name)}
                  </div>
                  <div>
                    <h2 className="h-card">{s.name}</h2>
                    <div className="small muted">
                      {t("itemMeta", {
                        country: countryName.of(s.country) ?? s.country,
                        date: format.dateTime(new Date(`${s.date}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }),
                      })}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
