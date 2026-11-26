import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { SiteHeader } from "../components/SiteHeader";
import { Footer } from "../components/Footer";
import { Icon } from "../components/Icon";
import { CtaBand, PageBand } from "../components/PageBand";
import { pageMetadata } from "../../i18n/metadata";

export function generateMetadata() {
  return pageMetadata("howItWorks.meta");
}

/** Step ids → icon and paragraph ids, in display order (text in howItWorks.steps). */
const STEPS: { id: string; icon: string; paragraphs: string[] }[] = [
  { id: "assessment", icon: "check-circle", paragraphs: ["p1", "p2", "p3"] },
  { id: "stage", icon: "layers", paragraphs: ["p1", "p2", "p3"] },
  { id: "session", icon: "play", paragraphs: ["p1", "p2", "p3"] },
  { id: "scan", icon: "camera", paragraphs: ["p1", "p2", "p3", "p4"] },
  { id: "timeline", icon: "trending-up", paragraphs: ["p1", "p2"] },
  { id: "clinician", icon: "stethoscope", paragraphs: ["p1", "p2"] },
];

/** How it works: dark band → the six steps as a numbered timeline → call to action. */
export default async function HowItWorksPage() {
  const t = await getTranslations("howItWorks");
  const format = await getFormatter();

  return (
    <>
      <SiteHeader />

      <main id="main">
        <PageBand title={t("hero.eyebrow")} subtitle={t("hero.title")} lead={t("hero.lead")} />

        <section className="section-sm">
          <div className="wrap-mid">
            <ol className="steps-tl">
              {STEPS.map((step, i) => (
                <li key={step.id}>
                  <div className="step-n" aria-hidden="true">
                    {format.number(i + 1)}
                  </div>
                  <div className="card card-pad-lg">
                    <div className="step-hd">
                      <div>
                        <div className="eyebrow">{t("stepLabel", { n: i + 1 })}</div>
                        <h2 className="h-card" style={{ marginTop: 2 }}>
                          {t(`steps.${step.id}.title`)}
                        </h2>
                      </div>
                      <div className="icon-tile" aria-hidden="true">
                        <Icon name={step.icon} size={20} />
                      </div>
                    </div>
                    <div className="prose" style={{ marginTop: 18 }}>
                      {step.paragraphs.map((p) => (
                        <p key={p}>{t(`steps.${step.id}.${p}`)}</p>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <CtaBand id="how-cta" title={t("notRight.title")} body={t("notRight.lead")}>
          <Link className="btn btn-lg band-btn" href="/sign-up">
            {t("notRight.cta")}
            <Icon name="arrow-right" size={18} />
          </Link>
        </CtaBand>
      </main>

      <Footer />
    </>
  );
}
