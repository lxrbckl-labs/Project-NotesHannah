import { Minimize } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, IconButton } from "../../../components/ui/button";
import { useHotkey } from "../../hotkeys";
import type { DockApi } from "../panels/dock/useDock";
import {
  DEFAULT_DENSITY,
  DEFAULT_WIDTH,
  densityAttribute,
  FLUSH_KEY,
  type PageChoice,
  type PageWidth,
  pageAttribute,
  pageChoice,
  readChoice,
  type TableDensity,
  writeChoice,
} from "./viewPrefs";

export interface ReaderView {
  density: TableDensity;
  /** The page on show: Normal, or Full screen. */
  page: PageChoice;
  setPage: (choice: PageChoice) => void;
  full: boolean;
  exitFull: () => void;
  /** The page without its margin, rounded corners and frame: edge to edge in the content area. */
  flush: boolean;
  setFlush: (flush: boolean) => void;
  phone: boolean;
}

/**
 * The reader's table density and page width (ui/viewPrefs.ts), both fixed at their defaults since the View
 * menu went, plus full screen and the flush page. They are attributes on <html> while a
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
  // The View menu is gone (2026-12-13): tables are always the default density and the page the default
  // width, whatever an earlier choice left in this browser. Full screen is the one choice left.
  const density = DEFAULT_DENSITY;
  const width: PageWidth = DEFAULT_WIDTH;
  const [full, setFull] = useState(false);
  // Flush is the page a document opens in; only a stored "off" (Padded page was chosen) changes that.
  const [flush, setFlushState] = useState(() => readChoice(FLUSH_KEY) !== "off");

  const setPage = useCallback((next: PageChoice) => setFull(next === "full"), []);
  const exitFull = useCallback(() => setFull(false), []);
  const setFlush = useCallback((next: boolean) => {
    writeChoice(FLUSH_KEY, next ? "on" : "off");
    setFlushState(next);
  }, []);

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
  }, []);
  useEffect(() => {
    const value = pageAttribute(page);
    if (!value) return;
    document.documentElement.dataset.docPage = value;
    return () => {
      delete document.documentElement.dataset.docPage;
    };
  }, [page]);

  useEffect(() => {
    if (!flush) return;
    document.documentElement.dataset.docFlush = "true";
    return () => {
      delete document.documentElement.dataset.docFlush;
    };
  }, [flush]);

  // F: full screen, or leave it (the hotkey list, "Document"). Escape is DocumentView's own key.
  useHotkey("doc.fullScreen", () => setFull((on) => !on));

  return { density, page, setPage, full, exitFull, flush, setFlush, phone };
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
        <Minimize className="size-[18px]" />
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
      <Minimize aria-hidden className="size-4" />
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
