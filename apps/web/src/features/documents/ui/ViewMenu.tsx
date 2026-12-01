import { Minimize2, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, IconButton } from "../../../components/ui/button";
import { Popover } from "../../../components/ui/popover";
import { SegmentedControl } from "../../../components/ui/segmented";
import { cn } from "../../../lib/cn";
import { KBD_CLASS, useHotkey, useHotkeyHint } from "../../hotkeys";
import type { DockApi } from "../panels/dock/useDock";
import {
  DENSITY_KEY,
  DENSITY_LABEL,
  densityAttribute,
  PAGE_LABEL,
  type PageChoice,
  type PageWidth,
  pageAttribute,
  pageChoice,
  pageChoices,
  parseDensity,
  parseWidth,
  readChoice,
  TABLE_DENSITIES,
  type TableDensity,
  WIDTH_KEY,
  writeChoice,
} from "./viewPrefs";

export interface ReaderView {
  density: TableDensity;
  setDensity: (density: TableDensity) => void;
  /** The Page choice on show (Normal, Wide or Full screen). */
  page: PageChoice;
  setPage: (choice: PageChoice) => void;
  full: boolean;
  exitFull: () => void;
  phone: boolean;
}

/**
 * The reader's table density and page width (ui/viewPrefs.ts). Both are attributes on <html> while a
 * document is open, so documents.css can reach the app around it (full screen hides the shell's bars)
 * and they go away with the document: leaving the page, or opening another document, leaves full screen.
 */
export function useReaderView({
  phone,
  documentId,
}: {
  phone: boolean;
  documentId: string;
}): ReaderView {
  const [density, setDensityState] = useState(() => parseDensity(readChoice(DENSITY_KEY)));
  const [width, setWidth] = useState<PageWidth>(() => parseWidth(readChoice(WIDTH_KEY)));
  const [full, setFull] = useState(false);

  const setDensity = useCallback((next: TableDensity) => {
    writeChoice(DENSITY_KEY, next);
    setDensityState(next);
  }, []);
  const setPage = useCallback((next: PageChoice) => {
    if (next === "full") {
      setFull(true);
      return;
    }
    setFull(false);
    writeChoice(WIDTH_KEY, next);
    setWidth(next);
  }, []);
  const exitFull = useCallback(() => setFull(false), []);

  // Another document in the same screen starts out of full screen too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the document changes
  useEffect(() => setFull(false), [documentId]);

  const page = pageChoice(width, full, phone);

  useEffect(() => {
    const value = densityAttribute(density);
    if (!value) return;
    document.documentElement.dataset.docTables = value;
    return () => {
      delete document.documentElement.dataset.docTables;
    };
  }, [density]);
  useEffect(() => {
    const value = pageAttribute(page);
    if (!value) return;
    document.documentElement.dataset.docPage = value;
    return () => {
      delete document.documentElement.dataset.docPage;
    };
  }, [page]);

  // F: full screen, or leave it (the hotkey list, "Document"). Escape is DocumentView's own key.
  useHotkey("doc.fullScreen", () => setFull((on) => !on));

  return { density, setDensity, page, setPage, full, exitFull, phone };
}

/** The "View" button in the document bar: tables and page width, as two rows of choices. */
export function ViewMenu({ view }: { view: ReaderView }) {
  const fullKey = useHotkeyHint("doc.fullScreen");
  return (
    <Popover
      label="View"
      side="bottom"
      align="end"
      className="w-[min(21rem,calc(100vw-24px))]"
      trigger={
        <IconButton variant="bare" size="sm" label="View" data-testid="view-button">
          <SlidersHorizontal className="size-[18px]" />
        </IconButton>
      }
    >
      <div className="grid gap-3" data-testid="view-menu">
        <div className="grid gap-1.5">
          <p className="m-0 text-label font-semibold text-text-muted">Tables</p>
          <SegmentedControl
            label="Tables"
            fill
            value={view.density}
            onValueChange={view.setDensity}
            items={TABLE_DENSITIES.map((value) => ({ value, label: DENSITY_LABEL[value] }))}
          />
        </div>
        <div className="grid gap-1.5">
          <p className="m-0 flex items-center justify-between gap-2 text-label font-semibold text-text-muted">
            Page
            {fullKey ? (
              <span className="font-normal">
                Full screen <span className={cn(KBD_CLASS, "ml-1")}>{fullKey}</span>
              </span>
            ) : null}
          </p>
          <SegmentedControl
            label="Page"
            fill
            value={view.page}
            onValueChange={view.setPage}
            items={pageChoices(view.phone).map((value) => ({ value, label: PAGE_LABEL[value] }))}
          />
        </div>
      </div>
    </Popover>
  );
}

/**
 * The way out of full screen. On a tablet or a computer a labelled button at the left of the document bar;
 * on a phone, where the bar has no room to spare, an icon in the View button's place.
 */
export function ExitFullScreen({ onExit, compact }: { onExit: () => void; compact: boolean }) {
  if (compact) {
    return (
      <IconButton
        variant="bare"
        size="sm"
        label="Exit full screen"
        onClick={onExit}
        data-testid="exit-full-screen"
      >
        <Minimize2 className="size-[18px]" />
      </IconButton>
    );
  }
  return (
    <Button
      size="sm"
      onClick={onExit}
      hotkey="doc.fullScreen"
      data-testid="exit-full-screen"
      className="ml-1"
    >
      <Minimize2 aria-hidden className="size-4" />
      Exit full screen
    </Button>
  );
}

/**
 * The document's sidebars as full screen shows them: put away, with her arrangement untouched. Asking for a
 * panel or a sidebar again (the Outline or Side notes button, the Panels menu, a side note or a source
 * reaching for its panel) calls `lift`, which brings them back as they were, and then does what was asked.
 */
export function awayDock(dock: DockApi, lift: () => void): DockApi {
  const then =
    <A extends unknown[]>(run: (...args: A) => void) =>
    (...args: A) => {
      lift();
      run(...args);
    };
  return {
    ...dock,
    peek: null,
    showing: () => false,
    visible: () => false,
    setPeek: (side) => {
      if (side) lift();
      dock.setPeek(side);
    },
    // "Show the left sidebar": bringing the sidebars back may already show it.
    toggleSide: (side) => {
      lift();
      if (!dock.showing(side)) dock.toggleSide(side);
    },
    reveal: then(dock.reveal),
    update: then(dock.update),
    commit: then(dock.commit),
    reset: then(dock.reset),
  };
}
