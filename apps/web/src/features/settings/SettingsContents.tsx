import { useEffect, useState } from "react";
import { cn } from "../../lib/cn";

interface Entry {
  /** The id of the card's heading. */
  id: string;
  title: string;
}

/** Put on the element that holds the Settings cards (SettingsPage), so the sidebar can find them. */
export const SETTINGS_CARDS_ATTR = "data-settings-cards";

/** The cards on the page, read from the page itself, so a new card is listed without touching this file. */
function readEntries(): Entry[] {
  const root = document.querySelector<HTMLElement>(`[${SETTINGS_CARDS_ATTR}]`);
  if (!root) return [];
  const entries: Entry[] = [];
  for (const section of root.querySelectorAll<HTMLElement>("section[aria-labelledby]")) {
    // A card that is not shown at this size is not listed.
    if (section.getClientRects().length === 0) continue;
    const id = section.getAttribute("aria-labelledby") ?? "";
    const title = document.getElementById(id)?.textContent?.trim();
    if (id && title) entries.push({ id, title });
  }
  return entries;
}

const cardOf = (id: string) => document.getElementById(id)?.closest("section") ?? null;

/**
 * The right sidebar on the Settings page: "On this page", the title of every card. A title takes her to its
 * card; the one she is reading is marked. It is the app's own right sidebar (the one that shows Details in
 * the library): the same button in the header, the same key, opens and closes it, and its inner edge drags
 * to resize it (app/AppShell). Computer layout only, like Details.
 */
export function SettingsContents() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [current, setCurrent] = useState<string | null>(null);

  // The list, kept in step with the page: the page may load after this sidebar, and a card can appear later.
  useEffect(() => {
    const main = document.getElementById("main");
    if (!main) return;
    const read = () =>
      setEntries((before) => {
        const next = readEntries();
        const same =
          before.length === next.length &&
          before.every((e, i) => e.id === next[i]?.id && e.title === next[i]?.title);
        return same ? before : next;
      });
    read();
    const observer = new MutationObserver(read);
    observer.observe(main, { childList: true, subtree: true });
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", read);
    };
  }, []);

  // The card she is reading: the last one whose top has passed the upper part of the scrolling area.
  useEffect(() => {
    const scroller = document.getElementById("main");
    if (!scroller || entries.length === 0) return;
    const mark = () => {
      const line = scroller.getBoundingClientRect().top + 140;
      let found = entries[0]?.id ?? null;
      for (const entry of entries) {
        const card = cardOf(entry.id);
        if (card && card.getBoundingClientRect().top <= line) found = entry.id;
      }
      // At the very bottom the last cards can never reach the line: the last one is then the current one.
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) {
        found = entries[entries.length - 1]?.id ?? found;
      }
      setCurrent(found);
    };
    mark();
    scroller.addEventListener("scroll", mark, { passive: true });
    return () => scroller.removeEventListener("scroll", mark);
  }, [entries]);

  return (
    <aside
      data-testid="settings-contents"
      aria-label="On this page"
      className="flex w-full min-w-0 flex-col border-l border-border bg-surface"
    >
      {/* Its button to close it is in the app header (app/AppShell), as for Details. */}
      <div className="flex items-center gap-2 border-b border-border p-2">
        <h2 className="min-w-0 flex-1 px-1 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted">
          On this page
        </h2>
      </div>
      <nav aria-label="Settings sections" className="min-h-0 flex-1 overflow-y-auto p-3">
        <ul className="grid gap-0.5">
          {entries.map((entry) => (
            <li key={entry.id}>
              <a
                href={`#${entry.id}`}
                aria-current={current === entry.id ? "location" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  cardOf(entry.id)?.scrollIntoView({ block: "start", behavior: "smooth" });
                }}
                className={cn(
                  "flex min-h-9 items-center gap-2 rounded-control px-2 text-ui transition-colors duration-(--duration-instant) hover:bg-surface-muted",
                  current === entry.id ? "font-semibold text-text" : "text-text-muted",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "h-4 w-0.5 shrink-0 rounded-pill",
                    current === entry.id ? "bg-accent" : "bg-transparent",
                  )}
                />
                <span className="min-w-0 truncate">{entry.title}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
