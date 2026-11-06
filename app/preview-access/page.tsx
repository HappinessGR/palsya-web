import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageMetadata } from "../../i18n/metadata";
import { previewPassword, safeNext } from "../../src/lib/preview-gate";
import { previewAccessAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { ...(await pageMetadata("common.previewGate.meta")), robots: { index: false, follow: false } };
}

const ERRORS = ["wrong", "rateLimited"] as const;

/** The password page shown before the site while SITE_PASSWORD is set (see src/lib/preview-gate.ts). */
export default async function PreviewAccessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  if (!previewPassword()) redirect(next);

  const t = await getTranslations("common.previewGate");
  const error = ERRORS.find((e) => e === sp.error);

  return (
    <main id="main" className="section">
      <div className="wrap" style={{ display: "flex", justifyContent: "center" }}>
        <div className="auth-card card card-pad-lg">
          <p className="eyebrow">{t("eyebrow")}</p>
          <h1 className="h-card" style={{ fontSize: "var(--t-2xl)", marginTop: 8 }}>
            {t("title")}
          </h1>
          <p className="muted" style={{ marginTop: 8 }}>
            {t("body")}
          </p>

          {error && (
            <div className="note note-safety" role="alert" style={{ marginTop: "var(--s-4)" }}>
              <div>{t(`errors.${error}`)}</div>
            </div>
          )}

          <form action={previewAccessAction} style={{ marginTop: "var(--s-5)" }}>
            <input type="hidden" name="next" value={next} />
            <div className="field">
              <label className="label" htmlFor="preview-password">
                {t("password")}
              </label>
              <input
                id="preview-password"
                name="password"
                type="password"
                required
                autoFocus
                autoComplete="current-password"
                className="input"
                aria-invalid={error === "wrong" || undefined}
              />
            </div>
            <button type="submit" className="btn btn-block">
              {t("submit")}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
