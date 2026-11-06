"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Icon } from "../components/Icon";
import { clinic, clinicAddressLine } from "../lib/clinic";

/**
 * Google Maps embed that loads only after the visitor clicks "Show map":
 * the iframe sets Google cookies, so it must not load before consent (GDPR).
 * The "Open in Google Maps" link works without loading anything.
 */
export function ClinicMap() {
  const t = useTranslations("contact.map");
  const locale = useLocale();
  const [show, setShow] = useState(false);
  const src = `https://maps.google.com/maps?q=${clinic.geo.lat},${clinic.geo.lng}&z=16&hl=${locale}&output=embed`;

  return (
    <div className="clinic-map">
      {show ? (
        <iframe
          className="clinic-map-frame"
          src={src}
          title={t("frameTitle", { address: clinicAddressLine })}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      ) : (
        <div className="clinic-map-placeholder">
          <Icon name="map-pin" size={30} />
          <p className="small">{t("consent")}</p>
          <button type="button" className="btn" onClick={() => setShow(true)}>
            {t("show")}
          </button>
        </div>
      )}
      <a className="link-arrow clinic-map-link" href={clinic.mapsUrl} target="_blank" rel="noopener noreferrer">
        {t("open")}
        <Icon name="arrow-right" size={16} />
      </a>
    </div>
  );
}
