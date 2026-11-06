import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { localeRegions, locales, type Locale } from "./config";

/**
 * Localised <title>, meta description and Open Graph tags for a page.
 * `key` is the full message path of an object holding `title` and
 * `description`, e.g. "pricing.meta" or "dashboard.progress.meta".
 * Pass `values` for titles that interpolate data (e.g. a user's name), and
 * `image` (a path under public/) for a page-specific og:image.
 */
export async function pageMetadata(
  key: string,
  values?: Record<string, string | number>,
  image?: { src: string; width: number; height: number; alt: string },
): Promise<Metadata> {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations();
  const title = t(`${key}.title`, values);
  const description = t(`${key}.description`, values);
  const siteName = t("common.meta.title");
  const og = (l: Locale) => localeRegions[l].replace("-", "_");
  const images = image ? [{ url: image.src, width: image.width, height: image.height, alt: image.alt }] : undefined;

  return {
    // Resolves relative og:image paths to absolute URLs.
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
    title,
    description,
    openGraph: {
      title,
      description,
      siteName,
      type: "website",
      locale: og(locale),
      alternateLocale: locales.filter((l) => l !== locale).map(og),
      images,
    },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images },
  };
}
