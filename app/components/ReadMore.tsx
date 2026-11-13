"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Shows the first few lines of long text with a "Read more" button that
 * opens the rest. The text itself stays server-rendered (passed as children),
 * so on-page text editing still finds it. The button only appears when the
 * text is actually longer than the collapsed height.
 */
export function ReadMore({
  more,
  less,
  lines,
  children,
}: {
  more: string;
  less: string;
  /** Lines shown while collapsed (default 4). */
  lines?: number;
  children: ReactNode;
}) {
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = body.current;
    if (!el) return;
    // Measured while collapsed; once opened the button stays so it can close again.
    const measure = () => {
      if (!el.classList.contains("open")) setOverflows(el.scrollHeight > el.clientHeight + 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="readmore">
      <div
        ref={body}
        id={id}
        className={open ? "readmore-body open" : "readmore-body"}
        style={lines ? ({ "--lines": lines } as CSSProperties) : undefined}
      >
        {children}
      </div>
      {overflows && (
        <button type="button" className="readmore-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? less : more}
        </button>
      )}
    </div>
  );
}
