import type { ReactNode } from "react";

/**
 * The dark band that opens every public page except the landing page (the
 * contact page's look, shared): eyebrow, the page's h1, a lead paragraph and
 * optional extras. Styles are the `.band*` rules in styles/marketing.css.
 *
 * Text arrives already rendered by the page's own t() calls, each in its own
 * element here, so on-page text editing still finds every string.
 *
 * Variants: "center" centres the text, "slim" uses less padding, "split" puts
 * `aside` (a photo, say) in a second column. `overlap` leaves room at the
 * bottom for the next section's cards to ride up over the band (.pull-up).
 */
export function PageBand({
  eyebrow,
  title,
  subtitle,
  meta,
  lead,
  before,
  actions,
  aside,
  children,
  variant = "default",
  center = false,
  overlap = false,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  /** An h2 directly under the h1 (a secondary heading). */
  subtitle?: ReactNode;
  /** Lines directly under the title (a job title, credentials). */
  meta?: ReactNode;
  lead?: ReactNode;
  /** Shown above the eyebrow (a back link). */
  before?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
  /** Extra content under the lead (topic pills, tabs). */
  children?: ReactNode;
  variant?: "default" | "slim" | "split";
  center?: boolean;
  overlap?: boolean;
}) {
  const cls = ["band", variant === "slim" && "band-slim", center && "band-center", overlap && "band-overlap"].filter(Boolean).join(" ");

  return (
    <section className={cls}>
      <div className={variant === "split" ? "wrap band-split-grid" : "wrap"}>
        <div className="band-text">
          {before}
          {eyebrow && <p className="band-eyebrow">{eyebrow}</p>}
          <h1 className="band-h1">{title}</h1>
          {subtitle && <h2 className="band-sub">{subtitle}</h2>}
          {meta}
          {lead && <p className="band-lead">{lead}</p>}
          {actions && <div className="band-actions">{actions}</div>}
          {children}
        </div>
        {aside}
      </div>
    </section>
  );
}

/** The closing call to action on the same dark band. */
export function CtaBand({ id, title, body, children }: { id: string; title: ReactNode; body?: ReactNode; children: ReactNode }) {
  return (
    <section className="band band-center band-cta" aria-labelledby={id}>
      <div className="wrap-mid">
        <h2 className="band-h2" id={id}>
          {title}
        </h2>
        {body && <p className="band-lead">{body}</p>}
        <div className="band-actions">{children}</div>
      </div>
    </section>
  );
}
