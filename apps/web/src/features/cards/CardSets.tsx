import { Layers, Plus, Star } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Modal } from "../../components/ui/dialog";
import { Field, inputClass, TextInput } from "../../components/ui/field";
import { Notice } from "../../components/ui/notice";
import { PageHeader } from "../../components/ui/page-header";
import { BAR_BUTTON, SectionTools } from "../../components/ui/section-bar";
import { EmptyState, Spinner } from "../../components/ui/states";
import { matchesWords } from "../../lib/search";
import type { CourseOption } from "../exams/types";
import type { CardSet, CardSetsApi } from "./types";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The Cards screen: her flashcard sets as a grid, each one a pile of cards for a course. "+ Set"
 * makes one; opening a set is where its cards are written, pasted, studied and removed.
 */
export function CardSets({
  api,
  refreshKey = 0,
  onOpen,
}: {
  api: CardSetsApi;
  refreshKey?: number;
  onOpen: (set: CardSet) => void;
}) {
  const [sets, setSets] = useState<CardSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const reload = useCallback(async () => {
    try {
      setSets(await api.listSets());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your sets.");
    }
  }, [api]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey reloads on demand
  useEffect(() => void reload(), [reload, refreshKey]);

  if (error)
    return (
      <Notice
        tone="danger"
        action={
          <Button size="sm" onClick={() => void reload()}>
            Try again
          </Button>
        }
      >
        {error}
      </Notice>
    );
  if (!sets) return <Spinner label="Loading your sets" />;

  const shown = sets.filter((s) => matchesWords([s.name, s.course, s.term], query));
  const courses = [...new Set(shown.map((s) => s.course))];
  const add = (
    <Button
      variant="primary"
      size="sm"
      className={BAR_BUTTON}
      data-testid="add-set"
      aria-label="Add a set"
      onClick={() => setAdding(true)}
    >
      <Plus size={16} aria-hidden /> Set
    </Button>
  );

  return (
    <div className="space-y-6" data-testid="card-sets">
      <SectionTools
        search={
          sets.length > 0 ? { value: query, onChange: setQuery, label: "Search sets" } : undefined
        }
        action={add}
      />
      <PageHeader
        title="Cards"
        description="Flashcard sets for each course. Open a set to write, paste, study or remove its cards."
      />
      {sets.length === 0 ? (
        <EmptyState
          title="No sets yet"
          headingLevel={3}
          compact
          icon={<Layers size={22} aria-hidden />}
          action={
            <Button variant="primary" onClick={() => setAdding(true)} data-testid="add-first-set">
              <Plus size={16} aria-hidden /> Make a set
            </Button>
          }
        >
          A set is a pile of flashcards for one course: type them, paste a list, or have an agent
          write them from your lectures.
        </EmptyState>
      ) : shown.length === 0 ? (
        <p className="text-ui text-text-muted" data-testid="no-sets-found">
          No set matches "{query}".
        </p>
      ) : (
        courses.map((course) => (
          <section key={course} aria-label={course || "No course"} className="space-y-3">
            <h2 className="text-label font-semibold uppercase tracking-wide text-text-muted">
              {course || "No course"}
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown
                .filter((s) => s.course === course)
                .map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(s)}
                      data-testid="set-tile"
                      className="block h-full w-full rounded-card text-left"
                    >
                      <Card padding="lg" interactive className="flex h-full flex-col gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-title font-semibold">{s.name}</h3>
                          <p className="truncate text-ui text-text-muted">{s.term}</p>
                        </div>
                        <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-ui text-text-muted">
                          <span className="font-medium text-text">{plural(s.cards, "card")}</span>
                          {s.due > 0 && <span className="text-accent">{s.due} due</span>}
                          {s.starred > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Star size={13} aria-hidden className="fill-current" /> {s.starred}
                            </span>
                          )}
                          {s.drafts > 0 && (
                            <span className="rounded-inline bg-accent-soft px-1.5 text-label font-medium text-accent">
                              {plural(s.drafts, "draft")}
                            </span>
                          )}
                        </p>
                      </Card>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
      {adding && (
        <NewSet
          api={api}
          onClose={() => setAdding(false)}
          onCreated={(set) => {
            setAdding(false);
            onOpen(set);
          }}
        />
      )}
    </div>
  );
}

/** Name a new set and choose its course. */
function NewSet({
  api,
  onClose,
  onCreated,
}: {
  api: CardSetsApi;
  onClose: () => void;
  onCreated: (set: CardSet) => void;
}) {
  const [name, setName] = useState("");
  const [courses, setCourses] = useState<CourseOption[] | null>(null);
  const [courseId, setCourseId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.listCourses().then(
      (list) => {
        if (!live) return;
        setCourses(list);
        setCourseId(list[0]?.id ?? "");
      },
      () => live && setCourses([]),
    );
    return () => {
      live = false;
    };
  }, [api]);
  const terms = [...new Set((courses ?? []).map((c) => c.term))];
  const create = async () => {
    setBusy(true);
    try {
      onCreated(await api.createSet({ name: name.trim(), courseId }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the set.");
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="New set"
      description="A set belongs to one course, so its cards can be found with that course's exams."
      footer={
        <>
          <Button data-cancel onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || !name.trim() || !courseId}
            onClick={() => void create()}
            data-testid="create-set"
          >
            Create
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && courseId && !busy) void create();
        }}
      >
        <Field label="Name">
          {(p) => (
            <TextInput
              {...p}
              autoFocus
              maxLength={80}
              placeholder="e.g. Beta blockers"
              value={name}
              onChange={(event) => setName(event.target.value)}
              data-testid="set-name"
            />
          )}
        </Field>
        <Field label="Course">
          {(p) =>
            courses === null ? (
              <Spinner inline label="Loading your courses" />
            ) : courses.length === 0 ? (
              <p className="text-ui text-text-muted">Add a course in the library first.</p>
            ) : (
              <select
                {...p}
                value={courseId}
                onChange={(event) => setCourseId(event.target.value)}
                className={inputClass}
                data-testid="set-course"
              >
                {terms.map((term) => (
                  <optgroup key={term} label={term}>
                    {(courses ?? [])
                      .filter((c) => c.term === term)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            )
          }
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
      </form>
    </Modal>
  );
}
