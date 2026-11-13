import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SiteHeader } from "./components/SiteHeader";
import { Footer } from "./components/Footer";
import { DocumentTitle } from "./components/DocumentTitle";
import { PageBand } from "./components/PageBand";

export default async function NotFound() {
  const t = await getTranslations("errors.notFound");

  return (
    <>
      <DocumentTitle title={t("meta.title")} />
      <SiteHeader />
      <main id="main">
        <PageBand
          center
          eyebrow={t("code")}
          title={t("title")}
          lead={t("body")}
          actions={
            <Link className="btn btn-lg band-btn" href="/">
              {t("home")}
            </Link>
          }
        />
      </main>
      <Footer />
    </>
  );
}
