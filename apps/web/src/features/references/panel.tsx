import { REFERENCE_KIND_LABEL, REFERENCE_KINDS, type ReferenceKind } from "@notes/schema";
import { Plus } from "lucide-react";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Chip } from "../../components/ui/badge";
import { Button, buttonClass } from "../../components/ui/button";
import { useLayout } from "../../lib/useMedia";

/** What the page lets the sidebar show and do. The page owns the state; the panel only reads and asks. */
export interface ReferencesPanelModel {
  kind: ReferenceKind | null;
  setKind: (kind: ReferenceKind | null) => void;
  course: string | null;
  setCourse: (course: string | null) => void;
  /** The courses her saved references sit in, as [id, name], by name. */
  courses: ReadonlyArray<readonly [string, string]>;
  /** False until she has saved one: with nothing to filter, the filters stay out. */
  hasSaved: boolean;
  /** True while any filter (words, kind or course) is on. */
  filtered: boolean;
  onClear: () => void;
  onNew: () => void;
}

interface Bridge {
  model: ReferencesPanelModel | null;
  /** True while the sidebar panel is on screen, so the page leaves its own controls out. */
  hosted: boolean;
  publish: (model: ReferencesPanelModel | null) => void;
  setHosted: (hosted: boolean) => void;
}

// No provider (the page on its own, in tests) means no sidebar: the page keeps its own controls.
const BridgeContext = createContext<Bridge | null>(null);

/** Put once above the shell, so the References page and the shell's right sidebar can see each other. */
export function ReferencesPanelProvider({ children }: { children: ReactNode }) {
  const [model, setModel] = useState<ReferencesPanelModel | null>(null);
  const [hosted, setHosted] = useState(false);
  const publish = useCallback((next: ReferencesPanelModel | null) => setModel(next), []);
  const value = useMemo(() => ({ model, hosted, publish, setHosted }), [model, hosted, publish]);
  return <BridgeContext value={value}>{children}</BridgeContext>;
}

/**
 * For the page: hands its state to the sidebar, and says whether the sidebar owns the controls. On a
 * computer it always does, open or closed: closing the sidebar puts them away, it does not move them back
 * onto the page. A phone or tablet has no right sidebar, so there the page keeps them.
 */
export function usePublishReferencesPanel(model: ReferencesPanelModel): boolean {
  const bridge = use(BridgeContext);
  const layout = useLayout();
  const publish = bridge?.publish;
  const { kind, setKind, course, setCourse, courses, hasSaved, filtered, onClear, onNew } = model;
  useEffect(() => {
    publish?.({ kind, setKind, course, setCourse, courses, hasSaved, filtered, onClear, onNew });
  }, [publish, kind, setKind, course, setCourse, courses, hasSaved, filtered, onClear, onNew]);
  // Leaving the page takes its controls out of the sidebar.
  useEffect(() => () => publish?.(null), [publish]);
  if (!bridge) return false;
  return layout === "computer" || bridge.hosted;
}

/** The kind chips: "All kinds" and each kind. The page and the sidebar both draw them. */
export function KindFilters({
  kind,
  setKind,
  className,
}: {
  kind: ReferenceKind | null;
  setKind: (kind: ReferenceKind | null) => void;
  className?: string;
}) {
  return (
    <>
      <Chip pressed={kind === null} onClick={() => setKind(null)} className={className}>
        All kinds
      </Chip>
      {REFERENCE_KINDS.map((k) => (
        <Chip
          key={k}
          pressed={kind === k}
          onClick={() => setKind(kind === k ? null : k)}
          className={className}
        >
          {REFERENCE_KIND_LABEL[k]}
        </Chip>
      ))}
    </>
  );
}

/** The course chips: "All courses" and each course her references sit in. */
export function CourseFilters({
  course,
  setCourse,
  courses,
  className,
}: {
  course: string | null;
  setCourse: (course: string | null) => void;
  courses: ReadonlyArray<readonly [string, string]>;
  className?: string;
}) {
  return (
    <>
      <Chip pressed={course === null} onClick={() => setCourse(null)} className={className}>
        All courses
      </Chip>
      {courses.map(([id, name]) => (
        <Chip
          key={id}
          pressed={course === id}
          onClick={() => setCourse(course === id ? null : id)}
          className={className}
        >
          {name}
        </Chip>
      ))}
    </>
  );
}

/**
 * The right sidebar on the References page: the add button, then the kind and course filters. It is the
 * app's own right sidebar, drawn by the shell (app/AppShell), so its button in the header opens and
 * closes it. The page keeps the state and the form (ReferencesPage).
 */
export function ReferencesPanel() {
  const bridge = use(BridgeContext);
  const setHosted = bridge?.setHosted;
  useEffect(() => {
    setHosted?.(true);
    return () => setHosted?.(false);
  }, [setHosted]);
  const model = bridge?.model ?? null;
  return (
    <aside
      data-testid="references-panel"
      aria-label="References"
      className="flex w-full min-w-0 flex-col border-l border-border bg-surface"
    >
      <div className="flex items-center gap-2 border-b border-border p-2">
        <h2 className="min-w-0 flex-1 px-1 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted">
          References
        </h2>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {model ? (
          <>
            <Button
              variant="primary"
              className="w-full"
              data-testid="new-reference"
              hotkey="references.new"
              onClick={model.onNew}
            >
              <Plus size={16} aria-hidden />
              Add Reference
            </Button>
            {model.hasSaved ? (
              <>
                {/* The body is padded by p-3; the lines run out to both edges of the sidebar. */}
                <hr className="-mx-3 border-border" />
                <nav aria-label="Filter by kind" className="flex flex-col gap-2">
                  <KindFilters kind={model.kind} setKind={model.setKind} className="w-full" />
                </nav>
                {model.courses.length > 0 ? (
                  <>
                    <hr className="-mx-3 border-border" />
                    <nav aria-label="Filter by course" className="flex flex-col gap-2">
                      <CourseFilters
                        course={model.course}
                        setCourse={model.setCourse}
                        courses={model.courses}
                        className="w-full"
                      />
                    </nav>
                  </>
                ) : null}
                {model.filtered ? (
                  <>
                    <hr className="-mx-3 border-border" />
                    <button
                      type="button"
                      className={buttonClass({ size: "sm", className: "w-full" })}
                      onClick={model.onClear}
                    >
                      Clear the filters
                    </button>
                  </>
                ) : null}
              </>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-text-muted">Your references and their filters show up here.</p>
        )}
      </div>
    </aside>
  );
}
