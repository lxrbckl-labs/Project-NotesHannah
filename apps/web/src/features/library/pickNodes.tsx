import type { NodeWithLinks } from "@notes/schema";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, EyeOff, Minus, Search } from "lucide-react";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "../../components/ui/button";
import { DialogFooter, Modal } from "../../components/ui/dialog";
import { Tooltip } from "../../components/ui/tooltip";
import { cn } from "../../lib/cn";
import { matchesWords } from "../../lib/search";
import type { PickedNode, PickNodes } from "../exams/types";
import { NodeIcon } from "./NodeIcon";
import { childrenQuery } from "./queries";

const Context = createContext<PickNodes | null>(null);

/** The exam planner asks the shell for lectures and folders: this is the shell's answer. */
export function usePickNodes(): PickNodes {
  const value = use(Context);
  if (!value) throw new Error("usePickNodes needs PickNodesProvider");
  return value;
}

/** The picker where there is one (inside the app's shell), or null (a form shown on its own). */
export function useOptionalPickNodes(): PickNodes | null {
  return use(Context);
}

type PickMode = "coverage" | "places";

/**
 * Choosable for exam coverage: lectures and folders (a folder covers everything inside it). For
 * the places a reference belongs with: courses, folders, lectures and documents.
 */
const pickable = (n: NodeWithLinks, mode: PickMode) =>
  mode === "places"
    ? ["course", "folder", "lecture", "document"].includes(n.kind)
    : n.kind === "lecture" || n.kind === "folder";

const DESCRIPTION: Record<PickMode, string> = {
  coverage: "A folder covers everything inside it.",
  places: "Choose the courses, folders, lectures or documents it belongs with.",
};

export function PickNodesProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<{
    selected: string[];
    title: string;
    mode: PickMode;
    allowNone: boolean;
  } | null>(null);
  const resolver = useRef<((value: PickedNode[] | null) => void) | null>(null);
  // What is typed in the header's search box; the tree under it narrows as she types.
  const [query, setQuery] = useState("");
  // Leave out the sections with nothing to choose in them; remembered on this device.
  const [hideEmpty, setHideEmptyState] = useState(() => {
    try {
      // On unless she turned it off.
      return localStorage.getItem(HIDE_EMPTY_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const setHideEmpty = (on: boolean) => {
    setHideEmptyState(on);
    try {
      localStorage.setItem(HIDE_EMPTY_KEY, on ? "on" : "off");
    } catch {
      // Not kept: the toggle still works for this visit.
    }
  };

  const pick = useCallback<PickNodes>(
    (options) =>
      new Promise((resolve) => {
        resolver.current?.(null);
        resolver.current = resolve;
        setQuery("");
        setRequest({
          selected: [...options.selected],
          title: options.title ?? "Choose lectures and folders",
          mode: options.pick ?? "coverage",
          allowNone: options.allowNone ?? false,
        });
      }),
    [],
  );

  const finish = (value: PickedNode[] | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setRequest(null);
  };

  return (
    <Context value={pick}>
      {children}
      <Modal
        open={!!request}
        onOpenChange={(open) => !open && finish(null)}
        sheet="touch"
        wide
        title={request?.title ?? "Choose"}
        description={DESCRIPTION[request?.mode ?? "coverage"]}
        headerExtra={
          // The picker's bar: search across the whole library, and what to leave out of the tree.
          <div
            role="toolbar"
            aria-label="Library"
            data-testid="pick-bar"
            className="flex flex-wrap items-center gap-1 rounded-card border border-border bg-surface-muted p-1"
          >
            <label className="flex min-h-11 min-w-0 flex-1 basis-56 items-center gap-1.5 rounded-control bg-surface px-2.5 text-text-muted ring-accent focus-within:text-text focus-within:ring-1 xl:min-h-8">
              <Search size={16} aria-hidden />
              <input
                type="search"
                aria-label="Search the library"
                placeholder="Search"
                data-testid="pick-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full min-w-0 bg-transparent text-ui text-text outline-none! placeholder:text-text-muted"
              />
            </label>
            {/* A toggle button, lit while it is on: "Hide empty" leaves out sections with nothing to choose. */}
            <button
              type="button"
              aria-pressed={hideEmpty}
              aria-label="Hide empty sections"
              data-testid="pick-hide-empty"
              onClick={() => setHideEmpty(!hideEmpty)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-label font-medium xl:min-h-8",
                hideEmpty
                  ? "bg-accent-soft text-accent"
                  : "text-text-muted hover:bg-surface hover:text-text",
              )}
            >
              <EyeOff size={16} aria-hidden /> Hide Empty
            </button>
          </div>
        }
      >
        {request ? (
          <PickerBody
            key={request.title}
            initial={request.selected}
            mode={request.mode}
            allowNone={request.allowNone}
            query={query}
            hideEmpty={hideEmpty}
            onDone={finish}
          />
        ) : null}
      </Modal>
    </Context>
  );
}

/** The library under the picker, whole: each parent's children, and every node by id. */
interface Tree {
  kids: Map<string | null, NodeWithLinks[]>;
  byId: Map<string, NodeWithLinks>;
}

const HIDE_EMPTY_KEY = "notes-pick-hide-empty";

/**
 * Loads the whole tree once (a request per parent, shared with the rest of the app's cache), so the
 * picker can search it, tick a whole section and hide the empty ones. A lecture's documents are only
 * loaded for "places", where they can be chosen.
 */
function useTree(mode: PickMode): { tree: Tree | null; failed: boolean } {
  const client = useQueryClient();
  const [tree, setTree] = useState<Tree | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const kids = new Map<string | null, NodeWithLinks[]>();
    const byId = new Map<string, NodeWithLinks>();
    const load = async (parentId: string | null): Promise<void> => {
      const all = await client.ensureQueryData(childrenQuery(parentId));
      const list = all.filter((n) => mode === "places" || n.kind !== "document");
      kids.set(parentId, list);
      for (const n of list) byId.set(n.id, n);
      await Promise.all(
        list
          .filter((n) => n.childCount > 0 && (n.kind !== "lecture" || mode === "places"))
          .map((n) => load(n.id)),
      );
    };
    load(null).then(
      () => live && setTree({ kids, byId }),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [client, mode]);
  return { tree, failed };
}

function PickerBody({
  initial,
  mode,
  allowNone,
  query,
  hideEmpty,
  onDone,
}: {
  initial: string[];
  mode: PickMode;
  allowNone: boolean;
  query: string;
  hideEmpty: boolean;
  onDone: (value: PickedNode[] | null) => void;
}) {
  const { tree, failed } = useTree(mode);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(initial));

  // What ticking a row that cannot itself be chosen (a term, "Lectures") stands for: the nearest
  // things under it that can be. A folder is one of them and is not opened further: it covers what
  // is inside it.
  const under = useMemo(() => {
    const memo = new Map<string, string[]>();
    if (!tree) return memo;
    const walk = (id: string): string[] => {
      const known = memo.get(id);
      if (known) return known;
      const out: string[] = [];
      for (const kid of tree.kids.get(id) ?? []) {
        if (pickable(kid, mode)) out.push(kid.id);
        else out.push(...walk(kid.id));
      }
      memo.set(id, out);
      return out;
    };
    for (const id of tree.byId.keys()) walk(id);
    return memo;
  }, [tree, mode]);

  // With a search: the rows that match, the rows above them, and everything under a match.
  const shown = useMemo(() => {
    if (!tree || !query.trim()) return null;
    const keep = new Set<string>();
    const below = (id: string) => {
      for (const kid of tree.kids.get(id) ?? []) {
        keep.add(kid.id);
        below(kid.id);
      }
    };
    for (const n of tree.byId.values()) {
      if (!matchesWords([n.name], query)) continue;
      keep.add(n.id);
      for (const up of n.ancestors) keep.add(up);
      below(n.id);
    }
    return keep;
  }, [tree, query]);

  if (failed) return <p className="p-3 text-sm text-danger">Could not load the library.</p>;
  if (!tree) return <p className="p-3 text-sm text-text-muted">Loading</p>;

  const toggle = (n: NodeWithLinks) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (pickable(n, mode)) {
        if (next.has(n.id)) next.delete(n.id);
        else next.add(n.id);
        return next;
      }
      // A section: all of it when any of it is missing, none of it when all of it is chosen.
      const ids = under.get(n.id) ?? [];
      const all = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (all) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  const picked = [...chosen].map((id) => {
    const n = tree.byId.get(id);
    return { id, title: n?.name ?? "", path: n?.path ?? "" };
  });
  const visible = (n: NodeWithLinks) =>
    (!shown || shown.has(n.id)) &&
    !(hideEmpty && !pickable(n, mode) && (under.get(n.id) ?? []).length === 0);
  const roots = (tree.kids.get(null) ?? []).filter(visible);

  return (
    <div className="flex flex-col gap-4">
      {roots.length === 0 ? (
        <p className="p-3 text-sm text-text-muted" data-testid="pick-empty">
          {query.trim()
            ? `Nothing in the library matches "${query.trim()}".`
            : "Nothing to choose yet."}
        </p>
      ) : (
        <fieldset className="m-0 grid min-w-0 gap-0.5 border-0 p-0">
          <legend className="sr-only">Library</legend>
          {roots.map((n) => (
            <Row
              key={n.id}
              node={n}
              depth={0}
              tree={tree}
              chosen={chosen}
              under={under}
              mode={mode}
              visible={visible}
              forceOpen={shown !== null}
              onToggle={toggle}
            />
          ))}
        </fieldset>
      )}
      <DialogFooter>
        <Button data-cancel onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={chosen.size === 0 && !allowNone}
          data-testid="pick-done"
          onClick={() => onDone(picked)}
        >
          Build ({chosen.size})
        </Button>
      </DialogFooter>
    </div>
  );
}

function Row({
  node,
  depth,
  tree,
  chosen,
  under,
  mode,
  visible,
  forceOpen,
  onToggle,
}: {
  node: NodeWithLinks;
  depth: number;
  tree: Tree;
  chosen: Set<string>;
  under: Map<string, string[]>;
  mode: PickMode;
  visible: (n: NodeWithLinks) => boolean;
  /** While searching every branch is open, so a match is never folded away. */
  forceOpen: boolean;
  onToggle: (n: NodeWithLinks) => void;
}) {
  const [folded, setFolded] = useState(depth >= 3);
  const kids = (tree.kids.get(node.id) ?? []).filter(visible);
  const expandable = kids.length > 0;
  const open = forceOpen || !folded;
  const can = pickable(node, mode);
  // A row that cannot be chosen stands for what is under it: all, some or none of it chosen.
  const group = can ? [] : (under.get(node.id) ?? []);
  const count = group.filter((id) => chosen.has(id)).length;
  const on = can ? chosen.has(node.id) : group.length > 0 && count === group.length;
  const some = !can && count > 0 && count < group.length;
  const usable = can || group.length > 0;
  return (
    <div>
      <div
        className={cn(
          "flex min-h-11 items-center gap-1 rounded-xl pr-2 xl:min-h-9",
          on && can && "bg-accent-soft text-accent",
        )}
        style={{ paddingLeft: depth * 18 }}
      >
        {expandable ? (
          <Tooltip content={`${open ? "Collapse" : "Expand"} ${node.name}`}>
            <button
              type="button"
              aria-label={`${open ? "Collapse" : "Expand"} ${node.name}`}
              aria-expanded={open}
              onClick={() => setFolded((v) => !v)}
              className="flex size-9 shrink-0 items-center justify-center rounded-control text-text-muted hover:bg-surface-muted"
            >
              <ChevronRight size={16} className={cn("transition-transform", open && "rotate-90")} />
            </button>
          </Tooltip>
        ) : (
          <span className="size-9 shrink-0" />
        )}
        <button
          type="button"
          disabled={!usable}
          aria-pressed={usable ? (some ? "mixed" : on) : undefined}
          data-testid="pick-row"
          data-kind={node.kind}
          onClick={() => onToggle(node)}
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-control px-1.5 text-left text-sm xl:min-h-9",
            !can && "text-text-muted",
            usable ? "hover:bg-surface-muted" : "cursor-default",
          )}
        >
          <NodeIcon kind={node.kind} section={node.section} size={18} />
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {/* A section says how much of it is chosen; a tick when all of it is. */}
          {!can && count > 0 ? (
            <span className="text-caption tabular-nums">
              {count} of {group.length}
            </span>
          ) : null}
          {on ? <Check size={16} aria-hidden /> : some ? <Minus size={16} aria-hidden /> : null}
        </button>
      </div>
      {open && expandable
        ? kids.map((kid) => (
            <Row
              key={kid.id}
              node={kid}
              depth={depth + 1}
              tree={tree}
              chosen={chosen}
              under={under}
              mode={mode}
              visible={visible}
              forceOpen={forceOpen}
              onToggle={onToggle}
            />
          ))
        : null}
    </div>
  );
}
