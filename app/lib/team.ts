/**
 * Palsya clinicians, shown on /about ("Our clinicians") and on /team/<id>.
 *
 * Text that visitors read is translated, so it lives in
 * locales/<locale>/team.json under people.<id>:
 *   title, credentials, photoAlt, shortBio, fullBio.p1 … p<fullBioParagraphs>, quote
 * Everything else (name, photo, languages, registration, links) is here.
 *
 * To add a clinician: copy the example entry at the bottom of `clinicians`,
 * add their photo to public/images/team/, and add people.<id> to team.json in
 * every locale (en first, then pt, nl, es, fr, de, af).
 */

export type ClinicianPhoto = {
  src: string;
  width: number;
  height: number;
  /** CSS object-position used when the photo is cropped to a portrait/square frame. */
  position: string;
};

export type Clinician = {
  /** Stable id: the URL (/team/<id>) and the key in team.json people.<id>. */
  id: string;
  /** Full name as written everywhere (not translated). */
  name: string;
  /** null shows an initials placeholder instead of a photo. */
  photo: ClinicianPhoto | null;
  /** How many paragraphs people.<id>.fullBio has (p1 … pN). */
  fullBioParagraphs: number;
  /** Whether people.<id>.quote exists. */
  hasQuote: boolean;
  /** ISO 639-1 codes; shown in the reader's language. Empty = not shown. */
  languages: string[];
  /** BIG registration number; null = not shown. */
  registrationNumber: string | null;
  socialLinks: { id: "linkedin" | "instagram" | "facebook"; url: string }[];
  /** The founder is featured in "Meet the founder" on /about. */
  founder?: boolean;
};

export const clinicians: Clinician[] = [
  {
    id: "margaritaPetrova",
    name: "Dr Margarita Petrova", // i18n-ignore -- personal name
    photo: {
      src: "/images/team/margarita-petrova.jpg",
      width: 2400,
      height: 1602,
      position: "86% 30%",
    },
    fullBioParagraphs: 6,
    // Her earlier quote was about cosmetic treatments, so it is not shown on Palsya.
    // TODO(content): add a quote about facial paralysis recovery (people.<id>.quote) and set this to true.
    hasQuote: false,
    // TODO(content): languages Dr Petrova consults in, e.g. ["nl", "en", "ru"].
    languages: [],
    // TODO(content): BIG registration number (shown with a link to verify it in the BIG register).
    registrationNumber: null,
    // TODO(content): memberships and certifications. Add a `memberships` field
    // (and the translated names to team.json) once they are confirmed.
    socialLinks: [{ id: "linkedin", url: "https://www.linkedin.com/in/margarita-petrova-06103525/" }],
    founder: true,
  },

  // Example: how to add another clinician. Uncomment, fill in, and add
  // people.janeDoe { title, credentials, photoAlt, shortBio, fullBio.p1…, quote? }
  // to locales/<locale>/team.json for every locale.
  //
  // {
  //   id: "janeDoe",
  //   name: "Dr Jane Doe",
  //   photo: { src: "/images/team/jane-doe.jpg", width: 1600, height: 2000, position: "50% 30%" },
  //   fullBioParagraphs: 3,
  //   hasQuote: false,
  //   languages: ["nl", "en"],
  //   registrationNumber: "12345678901",
  //   socialLinks: [],
  // },
];

export const founder = clinicians.find((c) => c.founder) ?? clinicians[0];

export const findClinician = (id: string) => clinicians.find((c) => c.id === id);

/** Absolute site URL for links in metadata and JSON-LD. */
export const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** OG image for the founder (1200×630 crop centred on her). */
export const founderOgImage = { src: "/images/team/margarita-petrova-og.jpg", width: 1200, height: 630 };
