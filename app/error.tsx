"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { DocumentTitle } from "./components/DocumentTitle";
import { PageBand } from "./components/PageBand";

export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("errors.error");

  return (
    <main id="main">
      <DocumentTitle title={t("title")} />
      <PageBand
        center
        title={t("title")}
        lead={t("body")}
        actions={
          <>
            <button type="button" className="btn btn-lg band-btn" onClick={() => retry()}>
              {t("retry")}
            </button>
            <Link className="btn btn-lg band-btn-ghost" href="/">
              {t("home")}
            </Link>
          </>
        }
      >
        {error.digest && <p className="band-meta-sub" style={{ marginTop: 16 }}>{t("reference", { digest: error.digest })}</p>}
      </PageBand>
    </main>
  );
}
