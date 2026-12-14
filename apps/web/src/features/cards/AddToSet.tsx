import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "../../components/ui/button";
import { Modal } from "../../components/ui/dialog";
import { Field, inputClass, TextInput } from "../../components/ui/field";
import { Notice } from "../../components/ui/notice";
import { Spinner } from "../../components/ui/states";
import { cn } from "../../lib/cn";
import type { CourseOption } from "../exams/types";
import type { CardSet, CardSetsApi, NewCard } from "./types";

const NEW = "__new__";

/**
 * Cards made somewhere else in the app (from words selected in a note, from a drug's page) on
 * their way into a set: she checks or rewrites them, picks one of her sets or names a new one,
 * and they are added.
 */
export function AddToSet({
  api,
  cards: given,
  courseId,
  nodeId,
  suggestedName = "",
  onClose,
  onAdded,
}: {
  api: CardSetsApi;
  /** The cards to start from. A side left empty is hers to fill in. */
  cards: NewCard[];
  /** The course they come from: its sets are offered first, and a new set goes to it. */
  courseId?: string | null | undefined;
  /** File the cards under this lecture or note. */
  nodeId?: string | undefined;
  /** A name for a new set, e.g. the drug's name. */
  suggestedName?: string;
  onClose: () => void;
  onAdded?: (set: CardSet, count: number) => void;
}) {
  const [cards, setCards] = useState<NewCard[]>(given);
  const [sets, setSets] = useState<CardSet[] | null>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [target, setTarget] = useState(NEW);
  const [name, setName] = useState(suggestedName);
  const [course, setCourse] = useState(courseId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the dialog opens
  useEffect(() => {
    let live = true;
    Promise.all([api.listSets(), api.listCourses()]).then(
      ([allSets, allCourses]) => {
        if (!live) return;
        // Sets of the course these cards come from lead the list.
        const mine = (s: CardSet) => (courseId && s.courseId === courseId ? 0 : 1);
        const ordered = [...allSets].sort((a, b) => mine(a) - mine(b));
        setSets(ordered);
        setCourses(allCourses);
        const first = ordered[0];
        if (first && mine(first) === 0 && !suggestedName) setTarget(first.id);
        setCourse((c) => c || allCourses[0]?.id || "");
      },
      (e) => live && setError(e instanceof Error ? e.message : "Could not load your sets."),
    );
    return () => {
      live = false;
    };
  }, []);

  const ready = cards
    .map((c) => ({ front: c.front.trim(), back: c.back.trim() }))
    .filter((c) => c.front && c.back);
  const canAdd = ready.length > 0 && (target !== NEW || (name.trim() !== "" && course !== ""));
  const terms = [...new Set(courses.map((c) => c.term))];
  const edit = (i: number, change: Partial<NewCard>) =>
    setCards((list) => list.map((c, at) => (at === i ? { ...c, ...change } : c)));

  const add = async () => {
    setBusy(true);
    try {
      const set =
        target === NEW
          ? await api.createSet({ name: name.trim(), courseId: course })
          : (sets?.find((s) => s.id === target) as CardSet);
      // Under the note only when the set is for the same course; otherwise the set's own place.
      const under = nodeId && courseId && set.courseId === courseId ? nodeId : undefined;
      await api.addCards(set.id, ready, under);
      onAdded?.(set, ready.length);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the cards.");
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onOpenChange={(o) => !o && onClose()}
      title={given.length === 1 ? "Make a flashcard" : "Make flashcards"}
      description="Check each card, then choose the set it goes in."
      footer={
        <>
          <Button data-cancel onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || !canAdd}
            onClick={() => void add()}
            data-testid="add-to-set"
          >
            Add ({ready.length})
          </Button>
        </>
      }
    >
      <div className="grid gap-5" data-testid="add-to-set-dialog">
        <ol className="grid max-h-80 gap-2 overflow-y-auto pr-1">
          {cards.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity but their place
            <li key={i} className="flex items-start gap-2" data-testid="new-card">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                <textarea
                  rows={2}
                  aria-label={`Term ${i + 1}`}
                  placeholder="Term or question"
                  maxLength={2000}
                  value={c.front}
                  onChange={(event) => edit(i, { front: event.target.value })}
                  data-testid="new-card-front"
                  className={cn(inputClass, "resize-y py-2")}
                />
                <textarea
                  rows={2}
                  aria-label={`Definition ${i + 1}`}
                  placeholder="Definition or answer"
                  maxLength={2000}
                  value={c.back}
                  onChange={(event) => edit(i, { back: event.target.value })}
                  data-testid="new-card-back"
                  className={cn(inputClass, "resize-y py-2")}
                />
              </div>
              {cards.length > 1 && (
                <IconButton
                  size="sm"
                  label="Leave this card out"
                  onClick={() => setCards((list) => list.filter((_, at) => at !== i))}
                >
                  <X size={16} />
                </IconButton>
              )}
            </li>
          ))}
        </ol>
        {sets === null ? (
          <Spinner inline label="Loading your sets" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Set">
              {(p) => (
                <select
                  {...p}
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  className={inputClass}
                  data-testid="target-set"
                >
                  <option value={NEW}>New set</option>
                  {sets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.course ? ` (${s.course})` : ""}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {target === NEW && (
              <>
                <Field label="Name">
                  {(p) => (
                    <TextInput
                      {...p}
                      maxLength={80}
                      placeholder="e.g. Beta blockers"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      data-testid="target-name"
                    />
                  )}
                </Field>
                <Field label="Course">
                  {(p) => (
                    <select
                      {...p}
                      value={course}
                      onChange={(event) => setCourse(event.target.value)}
                      className={inputClass}
                      data-testid="target-course"
                    >
                      {terms.map((term) => (
                        <optgroup key={term} label={term}>
                          {courses
                            .filter((c) => c.term === term)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  )}
                </Field>
              </>
            )}
          </div>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}
