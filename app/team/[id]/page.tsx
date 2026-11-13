import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "../../components/SiteHeader";
import { Footer } from "../../components/Footer";
import { Icon } from "../../components/Icon";
import { PageBand } from "../../components/PageBand";
import { clinic } from "../../lib/clinic";
import { clinicians, findClinician, founder, founderOgImage, siteUrl } from "../../lib/team";
import { pageMetadata } from "../../../i18n/metadata";
import { localeRegions, type Locale } from "../../../i18n/config";

/** Brand names, not translated. */
const NETWORKS = { linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook" } as const; // i18n-ignore -- brand names

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return clinicians.map((c) => ({ id: c.id }));
}

export async function generateMetadata({ params }: Props) {
  const c = findClinician((await params).id);
  if (!c) return {};
  const t = await getTranslations("team");
  const image =
    c.id === founder.id
      ? founderOgImage
      : c.photo
        ? { src: c.photo.src, width: c.photo.width, height: c.photo.height }
        : undefined;
  return pageMetadata(
    "team.meta",
    { name: c.name, bio: t(`people.${c.id}.shortBio`) },
    image ? { ...image, alt: t(`people.${c.id}.photoAlt`) } : undefined,
  );
}

/** Full profile of one clinician ("Read more" from /about). */
export default async function ClinicianPage({ params }: Props) {
  const c = findClinician((await params).id);
  if (!c) notFound();

  const t = await getTranslations("team");
  const ta = await getTranslations("about");
  const locale = (await getLocale()) as Locale;
  // i18n-ignore -- translation key path
  const key = `people.${c.id}`;
  const languageName = new Intl.DisplayNames([localeRegions[locale]], { type: "language" });
  const list = new Intl.ListFormat(localeRegions[locale], { style: "long", type: "conjunction" });

  const hasFacts = c.languages.length > 0 || !!c.registrationNumber || c.socialLinks.length > 0;

  const base = siteUrl();
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    // i18n-ignore -- schema.org type
    "@type": "Person",
    "@id": `${base}/team/${c.id}#person`,
    name: c.name,
    jobTitle: t(`${key}.title`),
    description: t(`${key}.shortBio`),
    image: c.photo ? `${base}${c.photo.src}` : undefined,
    // i18n-ignore -- URL, not UI text
    url: `${base}/team/${c.id}`,
    worksFor: { "@type": "MedicalClinic", "@id": `${base}/#clinic`, name: clinic.name },
    knowsLanguage: c.languages.length ? c.languages : undefined,
    sameAs: c.socialLinks.map((s) => s.url),
  }).replace(/</g, "\\u003c");

  return (
    <>
      <SiteHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <main id="main">
        <PageBand
          variant="split"
          before={
            <Link className="band-back" href="/about#clinicians">
              <Icon name="arrow-left" size={14} />
              {t("back")}
            </Link>
          }
          title={c.name}
          meta={
            <>
              <p className="band-meta">{t(`${key}.title`)}</p>
              <p className="band-meta-sub">{t(`${key}.credentials`)}</p>
            </>
          }
          aside={
            c.photo && (
              <div className="band-photo">
                <Image
                  src={c.photo.src}
                  alt={t(`${key}.photoAlt`)}
                  width={c.photo.width}
                  height={c.photo.height}
                  sizes="(max-width: 900px) 260px, 360px"
                  style={{ objectPosition: c.photo.position }}
                  preload
                />
              </div>
            )
          }
        />

        <section className="section-sm">
          <div className={hasFacts ? "wrap profile-grid" : "wrap-read"}>
            <div>
              <div className="prose">
                {Array.from({ length: c.fullBioParagraphs }, (_, i) => (
                  <p key={i}>{t(`${key}.fullBio.p${i + 1}`)}</p>
                ))}
              </div>
              {c.hasQuote && (
                <figure className="about-pullquote">
                  <blockquote>
                    <p>{t(`${key}.quote`)}</p>
                  </blockquote>
                  <figcaption>{c.name}</figcaption>
                </figure>
              )}
              <div className="about-cta-actions" style={{ justifyContent: "flex-start" }}>
                <Link className="btn btn-lg" href="/sign-up">
                  {ta("cta.start")}
                  <Icon name="arrow-right" size={18} />
                </Link>
                <Link className="btn btn-lg btn-ghost" href="/contact">
                  {ta("cta.contact")}
                </Link>
              </div>
            </div>

            {hasFacts && (
              <aside className="card card-pad-lg profile-side">
                {(c.languages.length > 0 || c.registrationNumber) && (
                  <dl className="kv">
                    {c.languages.length > 0 && (
                      <>
                        <dt>{t("languages")}</dt>
                        <dd>{list.format(c.languages.map((l) => languageName.of(l) ?? l))}</dd>
                      </>
                    )}
                    {c.registrationNumber && (
                      <>
                        <dt>{t("registration")}</dt>
                        <dd>{c.registrationNumber}</dd>
                      </>
                    )}
                  </dl>
                )}
                {c.socialLinks.length > 0 && (
                  <ul className="clinician-social">
                    {c.socialLinks.map((s) => (
                      <li key={s.id}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={t("social", { name: c.name, network: NETWORKS[s.id] })}>
                          <Icon name={s.id} size={20} />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </aside>
            )}
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
