"use client";

import { useState, useSyncExternalStore } from "react";
import { useFormatter } from "next-intl";

const subscribe = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverZone = () => undefined;

/** A date and time shown in the viewer's own time zone, with the zone named. */
export function LocalDateTime({ iso }: { iso: string }) {
  const format = useFormatter();
  // The server renders in the site's default zone; the browser then switches to its own.
  const timeZone = useSyncExternalStore(subscribe, browserZone, serverZone);
  return (
    <time dateTime={iso}>
      {format.dateTime(new Date(iso), {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
        ...(timeZone ? { timeZone } : {}),
      })}
    </time>
  );
}

/**
 * A date-and-time picker in the viewer's own time zone. The form receives the
 * chosen moment as a UTC ISO string in the hidden field `name`, so the server
 * never has to guess which zone the person meant.
 */
export function LocalDateTimeInput({ id, name, required }: { id: string; name: string; required?: boolean }) {
  const [value, setValue] = useState("");
  const date = value ? new Date(value) : null;
  const iso = date && !Number.isNaN(date.getTime()) ? date.toISOString() : "";
  return (
    <>
      <input
        id={id}
        type="datetime-local"
        className="input"
        value={value}
        required={required}
        onChange={(e) => setValue(e.target.value)}
      />
      <input type="hidden" name={name} value={iso} />
    </>
  );
}
