import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Icon } from "./Icon";
import type { Clinician } from "../lib/team";

const initials = (name: string) =>
  name
    .replace(/^Dr\.?\s+/, "")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("");

/** Card for one clinician in the /about grid: photo, name, title, short bio, "Read more". */
export async function ClinicianCard({ clinician: c }: { clinician: Clinician }) {
  const t = await getTranslations("team");
  const ta = await getTranslations("about");
  // i18n-ignore -- translation key path
  const key = `people.${c.id}`;

  return (
    <article className="card clinician-card">
      <div className="clinician-card-photo">
        {c.photo ? (
          <Image
            src={c.photo.src}
            alt={t(`${key}.photoAlt`)}
            width={c.photo.width}
            height={c.photo.height}
            sizes="(max-width: 560px) 100vw, (max-width: 960px) 50vw, 33vw"
            style={{ objectPosition: c.photo.position }}
          />
        ) : (
          <div className="clinician-card-initials" aria-hidden="true">
            {initials(c.name)}
          </div>
        )}
      </div>
      <div className="clinician-card-body">
        <h3 className="h-card">{c.name}</h3>
        <p className="clinician-card-title">{t(`${key}.title`)}</p>
        <p className="small muted">{t(`${key}.shortBio`)}</p>
        <Link className="link-arrow" href={`/team/${c.id}`} aria-label={ta("clinicians.readMoreLabel", { name: c.name })}>
          {ta("clinicians.readMore")}
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>
    </article>
  );
}
