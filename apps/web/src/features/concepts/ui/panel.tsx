import type { ConceptType } from "@notes/schema";
import { CONCEPT_TYPE_INFO, CONCEPT_TYPES } from "@notes/schema";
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
import { CONCEPT_TYPE_HUE } from "../../../lib/roles";
import { useLayout } from "../../../lib/useMedia";

/** What the Browse tab lets the sidebar show and do. The page owns the state; the panel reads and asks. */
export interface ConceptsPanelModel {
  /** The kind she is looking at, or null for all of them. */
  type: ConceptType | null;
  setType: (type: ConceptType | null) => void;
  /** How many concepts of each kind; null while the list loads. */
  counts: ReadonlyMap<ConceptType, number> | null;
  total: number | undefined;
}

interface Bridge {
  model: ConceptsPanelModel | null;
  /** True while the sidebar panel is on screen, so the page leaves its own chips out. */
  hosted: boolean;
  publish: (model: ConceptsPanelModel | null) => void;
  setHosted: (hosted: boolean) => void;
}

// No provider (the page on its own, in tests) means no sidebar: the page keeps its own chips.
const BridgeContext = createContext<Bridge | null>(null);

/** Put once above the shell, so the Concepts page and the shell's right sidebar can see each other. */
export function ConceptsPanelProvider({ children }: { children: ReactNode }) {
  const [model, setModel] = useState<ConceptsPanelModel | null>(null);
  const [hosted, setHosted] = useState(false);
  const publish = useCallback((next: ConceptsPanelModel | null) => setModel(next), []);
  const value = useMemo(() => ({ model, hosted, publish, setHosted }), [model, hosted, publish]);
  return <BridgeContext value={value}>{children}</BridgeContext>;
}

/**
 * For the Browse tab: hands its state to the sidebar, and says whether the sidebar owns the kind filters.
 * On a computer it always does, open or closed: closing the sidebar puts them away, it does not move them
 * back onto the page. A phone or tablet has no right sidebar, so there the page keeps them.
 */
export function usePublishConceptsPanel(model: ConceptsPanelModel): boolean {
  const bridge = use(BridgeContext);
  const layout = useLayout();
  const publish = bridge?.publish;
  const { type, setType, counts, total } = model;
  useEffect(() => {
    publish?.({ type, setType, counts, total });
  }, [publish, type, setType, counts, total]);
  // Leaving the tab (or the page) takes the filters out of the sidebar.
  useEffect(() => () => publish?.(null), [publish]);
  if (!bridge) return false;
  return layout === "computer" || bridge.hosted;
}

/** One kind filter. Pass no `type` for "All". */
export function TypeFilter({
  type,
  active,
  onClick,
  label,
  count,
  className,
}: {
  type?: ConceptType;
  active: boolean;
  onClick: () => void;
  label: string;
  count?: number | undefined;
  className?: string;
}) {
  return (
    <Chip
      hue={type ? CONCEPT_TYPE_HUE[type] : undefined}
      pressed={active}
      onClick={onClick}
      className={className}
    >
      {/* A flex row so that, in the sidebar's full-width chip, the count sits at the far end. */}
      <span className="flex items-center justify-between gap-2">
        <span className="truncate">{label}</span>
        {count !== undefined ? (
          <>
            {" "}
            <span className="tabular-nums opacity-80">{count}</span>
          </>
        ) : null}
      </span>
    </Chip>
  );
}

/** All and each kind that has concepts, with its count. The page and the sidebar both draw it. */
export function TypeFilters({
  model,
  className,
}: {
  model: ConceptsPanelModel;
  className?: string;
}) {
  const { type, setType, counts, total } = model;
  return (
    <>
      <TypeFilter
        active={type === null}
        onClick={() => setType(null)}
        label="All"
        count={total}
        className={className}
      />
      {CONCEPT_TYPES.filter((t) => counts?.has(t)).map((t) => (
        <TypeFilter
          key={t}
          type={t}
          active={type === t}
          onClick={() => setType(type === t ? null : t)}
          label={CONCEPT_TYPE_INFO[t].label}
          count={counts?.get(t)}
          className={className}
        />
      ))}
    </>
  );
}

/**
 * The right sidebar on the Concepts page: the kind filters for Browse. It is the app's own right sidebar,
 * drawn by the shell (app/AppShell), so its button in the header opens and closes it. The other tabs have
 * no filters that suit a sidebar, so there it says so and nothing more.
 */
export function ConceptsPanel() {
  const bridge = use(BridgeContext);
  const setHosted = bridge?.setHosted;
  useEffect(() => {
    setHosted?.(true);
    return () => setHosted?.(false);
  }, [setHosted]);
  const model = bridge?.model ?? null;
  return (
    <aside
      data-testid="concepts-panel"
      aria-label="Concepts"
      className="flex w-full min-w-0 flex-col border-l border-border bg-surface"
    >
      <div className="flex items-center gap-2 border-b border-border p-2">
        <h2 className="min-w-0 flex-1 px-1 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted">
          Concepts
        </h2>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {model ? (
          <nav aria-label="Filter by type" className="flex flex-col gap-2">
            <TypeFilters model={model} className="w-full [&>span:last-child]:flex-1" />
          </nav>
        ) : (
          <p className="text-sm text-text-muted">Filters apply to Browse.</p>
        )}
      </div>
    </aside>
  );
}
