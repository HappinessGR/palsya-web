/**
 * Palsya: the single source of truth for the clinic's contact details.
 * Read by /contact (cards, map, JSON-LD) and the site footer. Only verified
 * data lives here; anything not supplied is left out (see the TODOs below).
 * User-facing labels are translated in locales/<locale>/contact.json.
 *
 * Not available yet, so deliberately not shown anywhere:
 * TODO(content): KvK (Chamber of Commerce) number
 * TODO(content): VAT (btw) number
 * TODO(content): BIG / AGB registration of Dr Petrova
 */

/** ISO weekday (1 = Monday … 7 = Sunday) → schema.org day name. */
// i18n-ignore -- schema.org identifiers, never shown
export const SCHEMA_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export type OpeningDay = { day: 1 | 2 | 3 | 4 | 5 | 6 | 7; opens: string; closes: string } | { day: 1 | 2 | 3 | 4 | 5 | 6 | 7; closed: true };

export const clinic = {
  name: "Palsya",
  doctor: "Dr Margarita Petrova", // i18n-ignore -- personal name
  /** Year Dr Petrova opened her Amsterdam practice (not Palsya's founding year). */
  foundingYear: 2010,
  timeZone: "Europe/Amsterdam",

  phone: { display: "020 463 82 43", tel: "+31204638243" },
  email: "info@palsya.com",

  address: {
    street: "Valkenburgerstraat 188E", // i18n-ignore -- street address
    // TODO(content): confirm the postcode. The source site's text says 1011 NC,
    // but its Google Maps link uses 1011 MJ.
    postalCode: "1011 NC",
    city: "Amsterdam", // i18n-ignore -- place name
    countryCode: "NL",
  },

  geo: { lat: 52.368582, lng: 4.9048564 },
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=Valkenburgerstraat+188E+Amsterdam",

  /** Monday first. Times are local (Europe/Amsterdam), 24-hour "HH:MM". */
  hours: [
    { day: 1, closed: true },
    { day: 2, closed: true },
    { day: 3, opens: "09:00", closes: "18:00" },
    { day: 4, closed: true },
    { day: 5, opens: "09:00", closes: "18:00" },
    { day: 6, opens: "09:00", closes: "18:00" },
    { day: 7, closed: true },
  ] as OpeningDay[],

  social: [
    { id: "instagram", url: "https://www.instagram.com/acuvitae_beauty/" },
    { id: "facebook", url: "https://m.facebook.com/INJECTABLESACUPUNCTURE/?ref=bookmarks" },
    { id: "linkedin", url: "https://www.linkedin.com/in/margarita-petrova-06103525/" },
    // Click-to-chat with +31 6 51232918 (wa.me takes the number in international format, digits only).
    { id: "whatsapp", url: "https://wa.me/31651232918" },
  ] as const,
} as const;

export const isOpen = (d: OpeningDay): d is Extract<OpeningDay, { opens: string }> => !("closed" in d);

/** "Valkenburgerstraat 188E, 1011 NC Amsterdam" (Dutch address order; not translated). */
export const clinicAddressLine = `${clinic.address.street}, ${clinic.address.postalCode} ${clinic.address.city}`;

/** Today's ISO weekday (1–7) at the clinic, independent of the server's time zone. */
export function clinicWeekday(now: Date = new Date()): number {
  // i18n-ignore -- machine-readable weekday lookup, never shown
  const short = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: clinic.timeZone }).format(now);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(short) + 1; // i18n-ignore -- lookup keys
}

/** A fixed date that falls on the given ISO weekday, for formatting day names (2024-01-01 is a Monday). */
export const dateForWeekday = (day: number) => new Date(Date.UTC(2024, 0, day, 12));

/** "09:00" → a UTC Date at that clock time, for locale time formatting with timeZone "UTC". */
export const dateForTime = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2024, 0, 1, h, m));
};

/** schema.org MedicalClinic structured data for /contact. */
export function clinicJsonLd() {
  const open = clinic.hours.filter(isOpen);
  return {
    "@context": "https://schema.org",
    "@type": "MedicalClinic",
    name: clinic.name,
    telephone: clinic.phone.tel,
    email: clinic.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: clinic.address.street,
      postalCode: clinic.address.postalCode,
      addressLocality: clinic.address.city,
      addressCountry: clinic.address.countryCode,
    },
    geo: { "@type": "GeoCoordinates", latitude: clinic.geo.lat, longitude: clinic.geo.lng },
    hasMap: clinic.mapsUrl,
    openingHours: open.map((d) => `${SCHEMA_DAYS[d.day - 1].slice(0, 2)} ${d.opens}-${d.closes}`),
    openingHoursSpecification: open.map((d) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: `https://schema.org/${SCHEMA_DAYS[d.day - 1]}`,
      opens: d.opens,
      closes: d.closes,
    })),
    // Social profiles only: the WhatsApp entry is a chat link, not a profile.
    sameAs: clinic.social.flatMap((s) => (s.id === "whatsapp" ? [] : [s.url])),
  };
}
