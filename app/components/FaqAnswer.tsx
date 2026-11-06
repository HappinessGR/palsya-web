import Link from "next/link";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { localeNames, locales, type Locale } from "../../i18n/config";
import { extras, money } from "../lib/content";
import { FAQ_RESEARCH_URL, type FaqItem } from "../lib/faq";

/** Values the answers may use: prices and figures always come from app/lib/content.ts. */
export async function faqValues() {
  const locale = (await getLocale()) as Locale;
  return {
    count: locales.length,
    languages: new Intl.ListFormat(locale, { type: "conjunction" }).format(locales.map((l) => localeNames[l])),
    discount: new Intl.NumberFormat(locale, { style: "percent" }).format(extras.referralDiscount / 100),
    consultPrice: money(extras.consult.price, locale),
    monthlyPrice: money(extras.extension.price, locale),
  };
}

/** Links that answers can contain as <tag>…</tag>. */
export const faqLinks = {
  contact: (c: ReactNode) => <Link href="/contact">{c}</Link>,
  about: (c: ReactNode) => <Link href="/about">{c}</Link>,
  signup: (c: ReactNode) => <Link href="/sign-up">{c}</Link>,
  pricing: (c: ReactNode) => <Link href="/pricing">{c}</Link>,
  privacy: (c: ReactNode) => <Link href="/legal/privacy">{c}</Link>,
  research: (c: ReactNode) => (
    <a href={FAQ_RESEARCH_URL} target="_blank" rel="noopener noreferrer">
      {c}
    </a>
  ),
};

/** One FAQ answer: its paragraphs and bullet list in the order faq.ts gives. */
export async function FaqAnswer({ section, item }: { section: string; item: FaqItem }) {
  const t = await getTranslations("faq");
  const values = await faqValues();
  // i18n-ignore -- translation key path
  const key = `sections.${section}.items.${item.id}`;
  return (
    <>
      {item.blocks.map((b) =>
        b === "list" ? (
          <ul key={b}>
            {Array.from({ length: item.list ?? 0 }, (_, i) => (
              <li key={i}>{t(`${key}.list.l${i + 1}`, values)}</li>
            ))}
          </ul>
        ) : (
          <p key={b}>{t.rich(`${key}.${b}`, { ...values, ...faqLinks })}</p>
        ),
      )}
    </>
  );
}

/** The same answer as plain text, for the FAQPage structured data. */
export async function faqAnswerText(section: string, item: FaqItem): Promise<string> {
  const t = await getTranslations("faq");
  const values = await faqValues();
  // i18n-ignore -- translation key path
  const key = `sections.${section}.items.${item.id}`;
  const plain = Object.fromEntries(Object.keys(faqLinks).map((k) => [k, (c: string) => c]));
  return item.blocks
    .map((b) =>
      b === "list"
        ? Array.from({ length: item.list ?? 0 }, (_, i) => `• ${t(`${key}.list.l${i + 1}`, values)}`).join("\n")
        : t.markup(`${key}.${b}`, { ...values, ...plain }),
    )
    .join("\n\n");
}
