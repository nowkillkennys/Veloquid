"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** Scrolling column of a screen: clears the pill dock below `duo`, the home indicator above it. */
export const scrollCls = "min-h-0 flex-1 overflow-y-auto pb-[calc(112px+env(safe-area-inset-bottom))] duo:pb-[env(safe-area-inset-bottom)]";
// Screens use the page gutter; inside a pane column a slimmer one fits better until xl.
const column = "min-h-0 min-w-0 overflow-y-auto pb-[env(safe-area-inset-bottom)] [&>div]:px-6 xl:[&>div]:px-10";

/**
 * List + detail side by side (used from the `pane` breakpoint). The list stays mounted while rows
 * are opened, so its filters and scroll position are kept. Opening a row (a change of `detailKey`)
 * moves focus to the detail pane's heading; Escape inside the pane returns to the list and focus
 * goes back to the row. URLs are untouched: the detail route still deep-links.
 */
export function SplitPane({ list, detail, detailKey, detailLabel, empty, onClose, rowSelector }: {
  list: ReactNode; detail: ReactNode | null; detailKey: string | null; detailLabel: string; empty: string;
  onClose: () => void; rowSelector: (id: string) => string;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(detailKey); // a deep link opens without stealing focus
  useEffect(() => {
    if (detailKey === shown.current) return;
    const previous = shown.current;
    shown.current = detailKey;
    if (detailKey) {
      pane.current?.scrollTo({ top: 0 });
      // The detail screen renders its heading in the same commit; wait a frame for layout.
      requestAnimationFrame(() => {
        // The detail screen's own title, else the pane's hidden heading (Account details has a card, not an h1).
        const h = pane.current?.querySelector<HTMLElement>("h1") ?? fallback.current;
        if (!h) return;
        if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
        h.focus({ preventScroll: true });
      });
    } else if (previous) {
      const row = listRef.current?.querySelector<HTMLElement>(rowSelector(previous));
      const at = document.activeElement;
      // Closed from inside the pane (Escape or its back link): put focus back on the row it came from.
      if (row && (!at || at === document.body || pane.current?.contains(at))) row.focus();
    }
  }, [detailKey, rowSelector]);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
      <div ref={listRef} className={column}>{list}</div>
      <div ref={pane} role="region" aria-label={detailLabel} className={`${column} border-l border-border`}
        onKeyDown={(e) => {
          // Only keys pressed in the pane itself: dialogs and sheets are portalled outside it and handle their own Escape.
          if (e.key !== "Escape" || e.defaultPrevented || !detailKey || !pane.current?.contains(e.target as Node)) return;
          e.preventDefault();
          onClose();
        }}>
        {detail && <h2 ref={fallback} tabIndex={-1} className="sr-only">{detailLabel}</h2>}
        {detail ?? <p className="m-0 px-6 pt-10 text-base text-muted-foreground duo:pt-10 lg:pt-12 xl:px-10">{empty}</p>}
      </div>
    </div>
  );
}
