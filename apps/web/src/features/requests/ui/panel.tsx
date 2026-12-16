import { MessageCirclePlus } from "lucide-react";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Chip } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { REQUEST_STATUS_HUE } from "../../../lib/roles";
import { useLayout } from "../../../lib/useMedia";
import { Kbd, useHotkey, useHotkeyAria } from "../../hotkeys";
import { FILTER_LABEL, type Filter, STATUS_ORDER } from "../model/wording";
import type { RequestCounts } from "../types";

export const FILTERS: Filter[] = ["all", ...STATUS_ORDER];

/** What the page lets the sidebar show and do. The page owns the state; the panel only reads and asks. */
export interface RequestsPanelModel {
  filter: Filter;
  setFilter: (filter: Filter) => void;
  counts: RequestCounts | null;
  onNew: () => void;
}

interface Bridge {
  model: RequestsPanelModel | null;
  /** True while the sidebar panel is on screen, so the page leaves its own controls out. */
  hosted: boolean;
  publish: (model: RequestsPanelModel | null) => void;
  setHosted: (hosted: boolean) => void;
}

// No provider (the page on its own, in tests) means no sidebar: the page keeps its own controls.
const BridgeContext = createContext<Bridge | null>(null);

/** Put once above the shell, so the Requests page and the shell's right sidebar can see each other. */
export function RequestsPanelProvider({ children }: { children: ReactNode }) {
  const [model, setModel] = useState<RequestsPanelModel | null>(null);
  const [hosted, setHosted] = useState(false);
  const publish = useCallback((next: RequestsPanelModel | null) => setModel(next), []);
  const value = useMemo(() => ({ model, hosted, publish, setHosted }), [model, hosted, publish]);
  return <BridgeContext value={value}>{children}</BridgeContext>;
}

/**
 * For the page: hands its state to the sidebar, and says whether the sidebar owns the controls. On a
 * computer it always does, open or closed: closing the sidebar puts them away, it does not move them back
 * onto the page (Alex, 2026-12-15). A phone or tablet has no right sidebar, so there the page keeps them.
 */
export function usePublishRequestsPanel(model: RequestsPanelModel): boolean {
  const bridge = use(BridgeContext);
  const layout = useLayout();
  const publish = bridge?.publish;
  const { filter, setFilter, counts, onNew } = model;
  useEffect(() => {
    publish?.({ filter, setFilter, counts, onNew });
  }, [publish, filter, setFilter, counts, onNew]);
  // Leaving the page takes its controls out of the sidebar.
  useEffect(() => () => publish?.(null), [publish]);
  if (!bridge) return false;
  return layout === "computer" || bridge.hosted;
}

/** One status filter, with its number key (features/hotkeys/registry.ts, "Requests"). */
export function FilterChip({
  filter,
  count,
  pressed,
  onPick,
  className,
}: {
  filter: Filter;
  count: number | null;
  pressed: boolean;
  onPick: () => void;
  className?: string;
}) {
  const hotkey = `requests.filter.${filter}`;
  useHotkey(hotkey, onPick);
  const keys = useHotkeyAria(hotkey);
  return (
    <Chip
      hue={filter === "all" ? undefined : REQUEST_STATUS_HUE[filter]}
      pressed={pressed}
      data-testid={`filter-${filter}`}
      aria-keyshortcuts={keys}
      onClick={onPick}
      className={className}
    >
      <span>{filter === "all" ? "All" : FILTER_LABEL[filter]}</span>
      {count !== null ? (
        <>
          {" "}
          <span className="ml-1 tabular-nums opacity-80">{count}</span>
        </>
      ) : null}
      <Kbd hotkey={hotkey} className="ml-1.5" />
    </Chip>
  );
}

export function countFor(counts: RequestCounts | null, f: Filter): number | null {
  if (!counts) return null;
  if (f === "all") return counts.waiting + counts.in_progress + counts.done + counts.declined;
  return counts[f];
}

/**
 * The right sidebar on the Requests page: New request, then the status filters. It is the app's own right
 * sidebar (the one that shows Details in the library), drawn by the shell (app/AppShell), so its button in
 * the header opens and closes it. The page keeps the state and the dialogs (RequestsView).
 */
export function RequestsPanel() {
  const bridge = use(BridgeContext);
  const setHosted = bridge?.setHosted;
  useEffect(() => {
    setHosted?.(true);
    return () => setHosted?.(false);
  }, [setHosted]);
  const model = bridge?.model ?? null;
  return (
    <aside
      data-testid="requests-panel"
      aria-label="Requests"
      className="flex w-full min-w-0 flex-col border-l border-border bg-surface"
    >
      <div className="flex items-center gap-2 border-b border-border p-2">
        <h2 className="min-w-0 flex-1 px-1 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted">
          Requests
        </h2>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {model ? (
          <>
            <Button
              variant="primary"
              className="w-full"
              data-testid="new-request"
              hotkey="requests.new"
              onClick={model.onNew}
            >
              <MessageCirclePlus size={17} aria-hidden /> New request
            </Button>
            {/* The body is padded by p-3; the line runs out to both edges of the sidebar. */}
            <hr className="-mx-3 border-border" />
            <nav aria-label="Filter requests by status" className="flex flex-col gap-2">
              {FILTERS.map((f) => (
                <FilterChip
                  key={f}
                  filter={f}
                  count={countFor(model.counts, f)}
                  pressed={model.filter === f}
                  onPick={() => model.setFilter(f)}
                  className="w-full justify-between"
                />
              ))}
            </nav>
          </>
        ) : (
          <p className="text-sm text-text-muted">Your requests and their filters show up here.</p>
        )}
      </div>
    </aside>
  );
}
