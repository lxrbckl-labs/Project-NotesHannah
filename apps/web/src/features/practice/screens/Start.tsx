import { CalendarCheck, NotebookPen } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { HeaderArt } from "../../../components/art/pills";
import { Chip } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { Notice } from "../../../components/ui/notice";
import { PageHeader } from "../../../components/ui/page-header";
import { IN_BAR, SectionTools } from "../../../components/ui/section-bar";
import { StatTile } from "../../../components/ui/stat";
import { Spinner } from "../../../components/ui/states";
import { matchesWords } from "../../../lib/search";
import { useHotkey } from "../../hotkeys";
import { FILTER_KEYS, starredFirst, useExamStars, useStarFilter } from "../lib/favourites";
import { useAsync } from "../lib/hooks";
import type { PracticeScopeOption, PracticeStore, QuestionType, SessionState } from "../types";
import { PracticeApiError, QUESTION_TYPES, TYPE_LABELS } from "../types";
import { FavoriteStar, FavoritesFilter, NoFavorites } from "../ui/Favorites";
import { QUIET } from "../ui/quiet";
import { StatNumber } from "../ui/StatNumber";

const LENGTHS = [5, 10, 20];

const STAT_BUTTON =
  "block min-w-0 rounded-card text-left transition-shadow duration-(--duration-fast) hover:shadow-raised";

function defaultScope(
  scopes: readonly PracticeScopeOption[],
  currentNodeId?: string | null,
): PracticeScopeOption | null {
  return (
    scopes.find((s) => currentNodeId && s.id === `node:${currentNodeId}`) ??
    scopes.find((s) => s.kind === "exam") ??
    scopes.find((s) => s.kind === "node") ??
    scopes[0] ??
    null
  );
}

const nodeIdOf = (s: PracticeScopeOption) =>
  s.kind === "node" && s.scope.kind === "nodes" ? (s.scope.nodeIds[0] ?? null) : null;

/** A choice in the start bar: the same height and corners as the Start button beside it. */
const BAR_ITEM = "min-h-11 justify-center rounded-control! px-3.5 text-ui xl:min-h-9";

export function Start({
  store,
  currentNodeId,
  refreshKey = 0,
  onStarted,
  onResume,
  onOpenView,
}: {
  store: PracticeStore;
  currentNodeId?: string | null;
  refreshKey?: number;
  onStarted: (session: SessionState) => void;
  onResume: (sessionId: string) => void;
  onOpenView: (view: "cards" | "notebook") => void;
}) {
  const { data, error, loading, reload } = useAsync(
    () => store.getOverview({ currentNodeId: currentNodeId ?? null }),
    [store, currentNodeId, refreshKey],
  );
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [formats, setFormats] = useState<Set<QuestionType> | null>(null);
  const [length, setLength] = useState<number | "all">(10);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [filter, setFilter] = useStarFilter(FILTER_KEYS.start);
  const examStars = useExamStars();
  const [query, setQuery] = useState("");
  // Stars she changed here, shown at once while the library saves them (node id -> starred).
  const [nodeStars, setNodeStars] = useState<Record<string, boolean>>({});

  const starred = (s: PracticeScopeOption): boolean => {
    if (s.scope.kind === "exam") return examStars.stars.has(s.scope.examId);
    const nodeId = nodeIdOf(s);
    return nodeId ? (nodeStars[nodeId] ?? s.favourite ?? false) : false;
  };
  const canStar = (s: PracticeScopeOption) =>
    s.scope.kind === "exam" || (nodeIdOf(s) !== null && !!store.setNodeFavourite);
  // Starred rows lead; with Favorites chosen they are the only rows.
  const visible = data
    ? starredFirst(
        data.scopes.filter(
          (s) => (filter === "all" || starred(s)) && matchesWords([s.label, s.detail], query),
        ),
        starred,
      )
    : [];

  // The chosen row, or the default among the rows on show (a hidden row is never started).
  const scope = visible.find((s) => s.id === scopeId) ?? defaultScope(visible, currentNodeId);

  // Without a choice of her own, every type that has questions is on.
  const available = useMemo(
    () => (scope ? QUESTION_TYPES.filter((t) => scope.counts[t] > 0) : []),
    [scope],
  );
  const chosen = useMemo(
    () =>
      scope?.dueOnly
        ? new Set<QuestionType>(["flashcard"])
        : new Set(available.filter((t) => !formats || formats.has(t))),
    [available, formats, scope],
  );
  const total = scope ? [...chosen].reduce((n, t) => n + scope.counts[t], 0) : 0;
  const lengthOptions = LENGTHS.filter((n) => n < total);
  const effective = length === "all" || length >= total ? total : length;
  // "Start" by key (features/hotkeys/registry.ts); `start` is made below, once the overview is in.
  const startNow = useRef<() => void>(() => {});
  useHotkey("practice.start", () => startNow.current(), {
    enabled: !!data && !starting && effective > 0,
  });

  if (loading && !data) return <Spinner label="Getting things ready" />;
  if (error && !data)
    return (
      <Notice
        tone="danger"
        action={
          <Button size="sm" onClick={reload}>
            Try again
          </Button>
        }
      >
        {error}
      </Notice>
    );
  if (!data) return null;

  const toggleStar = async (s: PracticeScopeOption) => {
    // Keep what is chosen chosen: a star moves rows, and the default would follow them.
    if (scopeId === null && scope) setScopeId(scope.id);
    const next = !starred(s);
    if (s.scope.kind === "exam") {
      examStars.set(s.scope.examId, next);
      return;
    }
    const nodeId = nodeIdOf(s);
    if (!nodeId || !store.setNodeFavourite) return;
    setNodeStars((m) => ({ ...m, [nodeId]: next }));
    try {
      await store.setNodeFavourite(nodeId, next);
    } catch {
      setNodeStars((m) => ({ ...m, [nodeId]: !next }));
      setProblem("The star could not be saved. Try again.");
    }
  };

  const toggle = (t: QuestionType) => {
    const next = new Set(chosen);
    if (next.has(t)) next.delete(t);
    else next.add(t);
    setFormats(next);
  };

  const start = async () => {
    if (!scope || starting || effective === 0) return;
    setStarting(true);
    setProblem(null);
    try {
      const s = await store.startSession({
        scope: scope.scope,
        formats: [...chosen],
        length: Math.max(1, effective),
        ...(scope.dueOnly ? { dueOnly: true } : {}),
      });
      onStarted(s);
    } catch (e) {
      setProblem(
        e instanceof PracticeApiError || e instanceof Error ? e.message : "Could not start.",
      );
    } finally {
      setStarting(false);
    }
  };
  startNow.current = () => void start();

  return (
    <div className="space-y-8" data-testid="start">
      <SectionTools
        search={{ value: query, onChange: setQuery, label: "Search what to practice" }}
        filter={<FavoritesFilter value={filter} onChange={setFilter} className={IN_BAR} />}
      />
      <PageHeader
        art={<HeaderArt kind="practice" />}
        title="Practice"
        description="Choose what to work on. One tap starts a session."
      />

      {data.unfinished && (
        <Card
          hue="accent"
          padding="lg"
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
          data-testid="resume-card"
        >
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-tone-text">Pick up where you left off</p>
            <p className="text-ui">
              {data.unfinished.scopeLabel}: {data.unfinished.answered} of {data.unfinished.total}{" "}
              answered
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              data-testid="resume-session"
              onClick={() => onResume((data.unfinished as { id: string }).id)}
            >
              Resume
            </Button>
            <Button
              variant="ghost"
              className={QUIET}
              onClick={async () => {
                await store.abandonSession((data.unfinished as { id: string }).id);
                reload();
              }}
            >
              Discard
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => onOpenView("cards")} className={STAT_BUTTON}>
          <StatTile
            label="Cards due today"
            icon={<CalendarCheck />}
            hue="blue"
            value={<StatNumber value={data.dueToday} testId="due-today" />}
          />
        </button>
        <button type="button" onClick={() => onOpenView("notebook")} className={STAT_BUTTON}>
          <StatTile
            label="In your notebook"
            icon={<NotebookPen />}
            hue="orange"
            value={<StatNumber value={data.notebookSize} testId="notebook-size" />}
          />
        </button>
      </div>

      <div className="space-y-3">
        <div id="scope-title" className="text-body font-semibold">
          What to practice
        </div>
        {visible.length === 0 && query.trim() ? (
          <NoFavorites>{`Nothing to practice matches "${query.trim()}".`}</NoFavorites>
        ) : visible.length === 0 && filter === "favorites" ? (
          <NoFavorites>
            Nothing starred yet. Choose All, then tap the star on a lecture, course or exam to keep
            it here.
          </NoFavorites>
        ) : (
          <fieldset aria-labelledby="scope-title" className="grid gap-2.5 md:grid-cols-2">
            {visible.map((s) => {
              const on = scope?.id === s.id;
              const star = canStar(s);
              return (
                // The row is a box holding the choice and, beside it, the star; a button cannot sit
                // inside the label, or tapping the star would also choose the row.
                <div
                  key={s.id}
                  data-testid="scope-row"
                  className={`flex min-h-16 items-center rounded-card border transition-colors duration-(--duration-instant) has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent ${
                    on
                      ? "border-accent bg-accent-soft"
                      : "border-border bg-surface hover:bg-surface-muted"
                  } ${star ? "pr-2" : ""}`}
                >
                  <label
                    className={`flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch py-3 pl-4 ${star ? "pr-2" : "pr-4"}`}
                  >
                    <input
                      type="radio"
                      name="scope"
                      className="size-5 accent-[var(--color-accent)]"
                      checked={on}
                      onChange={() => {
                        setScopeId(s.id);
                        setFormats(null);
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{s.label}</span>
                      {s.detail && (
                        <span className={`block text-ui ${on ? "" : "text-text-muted"}`}>
                          {s.detail}
                        </span>
                      )}
                    </span>
                    <span className={`text-ui tabular-nums ${on ? "" : "text-text-muted"}`}>
                      {s.total}
                    </span>
                  </label>
                  {star && (
                    <FavoriteStar
                      name={s.label}
                      on={starred(s)}
                      onToggle={() => void toggleStar(s)}
                    />
                  )}
                </div>
              );
            })}
          </fieldset>
        )}
      </div>

      {problem && <Notice tone="danger">{problem}</Notice>}

      {/* One bar: which question types, how many questions, and the button that starts them. Solid,
          never see-through, so it reads cleanly over any background. From tablet up it is one card in
          the page: the types under their title, a line, then the lower row. On a phone the types stay in the page and only
          the lower row rests on the tab bar (the main area clears exactly its height); the wrapper
          is `contents` there, so that row sticks to the page and not to this box. */}
      <div
        data-testid="practice-bar"
        className="max-md:contents md:rounded-card md:border md:border-border-strong md:bg-surface md:shadow-card"
      >
        {scope && !scope.dueOnly && (
          <fieldset className="m-0 min-w-0 border-0 p-0 space-y-3 max-md:mb-8 md:border-b md:border-border md:px-3 md:pt-3 md:pb-2.5">
            <legend className="sr-only">Question types</legend>
            <span aria-hidden className="block text-body font-semibold">
              Question types
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUESTION_TYPES.map((t) => {
                const n = scope.counts[t];
                return (
                  <Chip
                    key={t}
                    disabled={n === 0}
                    pressed={chosen.has(t)}
                    data-testid={`format-${t}`}
                    onClick={() => toggle(t)}
                    className={BAR_ITEM}
                  >
                    {TYPE_LABELS[t]} <span className="tabular-nums">{n}</span>
                  </Chip>
                );
              })}
            </div>
          </fieldset>
        )}
        <div className="sticky bottom-0 z-(--z-sticky) max-md:-mx-4 max-md:border-t max-md:border-border max-md:bg-surface max-md:px-4 max-md:py-2.5 md:static">
          <div data-testid="start-bar" className="flex flex-wrap items-center gap-2 md:p-2">
            {total > 0 && (
              <fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0">
                <legend className="sr-only">How many</legend>
                <span aria-hidden className="px-1.5 text-label font-medium text-text-muted">
                  How many
                </span>
                {lengthOptions.map((n) => (
                  <Chip
                    key={n}
                    pressed={length === n}
                    onClick={() => setLength(n)}
                    className={`${BAR_ITEM} min-w-11 tabular-nums`}
                  >
                    {n}
                  </Chip>
                ))}
                <Chip
                  pressed={length === "all" || !lengthOptions.includes(length)}
                  onClick={() => setLength("all")}
                  className={BAR_ITEM}
                >
                  All {total}
                </Chip>
              </fieldset>
            )}
            <Button
              variant="primary"
              className="ml-auto min-w-48 flex-1 sm:flex-none"
              data-testid="start-session"
              hotkey="practice.start"
              disabled={starting || effective === 0}
              onClick={start}
            >
              {effective === 0
                ? "Nothing to practice here yet"
                : starting
                  ? "Starting..."
                  : `Start ${effective} ${effective === 1 ? "question" : "questions"}`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
