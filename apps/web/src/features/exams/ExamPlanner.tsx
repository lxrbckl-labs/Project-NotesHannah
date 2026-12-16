import { ClipboardList, GraduationCap, Pencil, Play, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button, IconButton } from "../../components/ui/button";
import { Card, CardTitle } from "../../components/ui/card";
import { ConfirmDialog } from "../../components/ui/dialog";
import { Notice } from "../../components/ui/notice";
import { PageHeader } from "../../components/ui/page-header";
import { ProgressBar } from "../../components/ui/progress";
import { BAR_BUTTON, IN_BAR, SectionTools } from "../../components/ui/section-bar";
import { EmptyState, Spinner } from "../../components/ui/states";
import { matchesWords } from "../../lib/search";
import { formatDay } from "../practice/lib/dates";
import { FILTER_KEYS, starredFirst, useExamStars, useStarFilter } from "../practice/lib/favourites";
import { FavoriteStar, FavoritesFilter, NoFavorites } from "../practice/ui/Favorites";
import { QUIET } from "../practice/ui/quiet";
import { ExamForm } from "./ExamForm";
import type { ExamInput, ExamSummary, ExamsApi, PickNodes } from "./types";
import { useExamsUsed } from "./used";

function useExams(api: ExamsApi, refreshKey: number) {
  const [exams, setExams] = useState<ExamSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setExams(await api.listExams());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load exams.");
    }
  }, [api]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey reloads on demand
  useEffect(() => void reload(), [reload, refreshKey]);
  return { exams, error, reload };
}

function ProgressLine({ exam }: { exam: ExamSummary }) {
  const p = exam.progress;
  return (
    <div className="space-y-1.5">
      <ProgressBar
        size="sm"
        value={p.attempted}
        max={Math.max(1, p.questionCount)}
        label={`${p.attempted} of ${p.questionCount} questions practiced`}
      />
      <p className="text-ui text-text-muted" data-testid="exam-progress">
        Practiced {p.attempted} of {p.questionCount} questions
        {p.inNotebook > 0 && ` · ${p.inNotebook} in your notebook`}
        {p.dueCards > 0 && ` · ${p.dueCards} ${p.dueCards === 1 ? "card" : "cards"} due`}
      </p>
    </div>
  );
}

/** A compact card for the home screen: the next few exams with their review progress. */
export function UpcomingExamsCard({
  api,
  onPractice,
  onOpenPlanner,
  refreshKey = 0,
  limit = 3,
}: {
  api: ExamsApi;
  /** Open the setup page for a new practice exam of it. */
  onPractice: (exam: ExamSummary) => void;
  onOpenPlanner?: () => void;
  refreshKey?: number;
  limit?: number;
}) {
  const { exams, error } = useExams(api, refreshKey);
  const upcoming = (exams ?? []).filter((e) => e.daysRemaining >= 0).slice(0, limit);
  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!exams) return null;
  return (
    <Card padding="lg" as="section" aria-labelledby="upcoming-exams" data-testid="upcoming-exams">
      <CardTitle
        id="upcoming-exams"
        title="Upcoming exams"
        action={
          onOpenPlanner ? (
            <Button variant="ghost" size="sm" className={QUIET} onClick={onOpenPlanner}>
              Plan
            </Button>
          ) : undefined
        }
      />
      {upcoming.length === 0 ? (
        <p className="text-ui text-text-muted">
          No exams coming up. Add one to see how your review is going.
        </p>
      ) : (
        <ul className="space-y-4">
          {upcoming.map((e) => (
            <li key={e.id} className="space-y-2" data-testid="upcoming-exam">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate font-medium">{e.title}</p>
              </div>
              <ProgressLine exam={e} />
              <Button variant="secondary" size="sm" onClick={() => onPractice(e)}>
                Practice for this
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The exam planner: exams per course, with date, coverage and review progress. */
/** How many exams the "Recents" row shows. */
const RECENT = 3;

/** Search looks at the title, the course and what the exam covers. */
const matches = (exam: ExamSummary, query: string) =>
  matchesWords([exam.title, exam.course, ...exam.coverage.map((c) => c.title)], query);

export function ExamPlanner({
  api,
  pickNodes,
  onPractice,
  onContinue,
  refreshKey = 0,
}: {
  api: ExamsApi;
  pickNodes: PickNodes;
  /** Open the setup page for a new practice exam of it. */
  onPractice: (exam: ExamSummary) => void;
  /** Pick up the practice exam she left unfinished. Without it no exam offers to continue. */
  onContinue?: (sessionId: string) => void;
  refreshKey?: number;
}) {
  const { exams, error, reload } = useExams(api, refreshKey);
  const [editing, setEditing] = useState<ExamSummary | "new" | null>(null);
  const [deleting, setDeleting] = useState<ExamSummary | null>(null);
  const [filter, setFilter] = useStarFilter(FILTER_KEYS.exams);
  const examStars = useExamStars();
  const [query, setQuery] = useState("");
  const { used, touch } = useExamsUsed();

  if (error && !exams)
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
  if (!exams) return <Spinner label="Loading exams" />;

  const courses = [...new Set(exams.map((e) => e.course))];
  const loadCourses = api.listCourses
    ? () => api.listCourses?.() ?? Promise.resolve([])
    : undefined;
  const starred = (e: ExamSummary) => examStars.stars.has(e.id);
  // Starred exams lead their course, and a course with a starred exam leads the page.
  const shown = starredFirst(
    exams.filter((e) => (filter === "all" || starred(e)) && matches(e, query)),
    starred,
  );
  const searching = query.trim().length > 0;
  // The few she last worked on or added, whichever is later, as titles: a press goes to that card.
  const lastTouched = (e: ExamSummary) => Math.max(used[e.id] ?? 0, Date.parse(e.createdAt) || 0);
  const recent =
    searching || filter !== "all"
      ? []
      : [...exams].sort((a, b) => lastTouched(b) - lastTouched(a)).slice(0, RECENT);
  const shownCourses = [...new Set(shown.map((e) => e.course))];
  const save = async (input: ExamInput) => {
    if (editing && editing !== "new") {
      await api.updateExam(editing.id, input);
      touch(editing.id);
    } else await api.createExam(input);
    await reload();
  };

  return (
    <div className="space-y-6" data-testid="exam-planner">
      <SectionTools
        search={
          exams.length > 0 ? { value: query, onChange: setQuery, label: "Search exams" } : undefined
        }
        filter={
          exams.length > 0 ? (
            <FavoritesFilter value={filter} onChange={setFilter} className={IN_BAR} />
          ) : null
        }
        action={
          <Button
            variant="primary"
            size="sm"
            className={BAR_BUTTON}
            data-testid="add-exam"
            aria-label="Add an exam"
            onClick={() => setEditing("new")}
          >
            <Plus size={16} aria-hidden /> Exam
          </Button>
        }
      />
      <PageHeader
        title="Exams"
        description="Add an exam and what it covers. Practice sessions can then draw from exactly that material."
      />

      {exams.length === 0 ? (
        <EmptyState
          title="No exams yet"
          headingLevel={3}
          compact
          action={
            <Button variant="primary" onClick={() => setEditing("new")}>
              Add your first exam
            </Button>
          }
        >
          Pick a date and the lectures it covers, and this page shows how much you have reviewed.
        </EmptyState>
      ) : null}

      {exams.length > 0 && shown.length === 0 && !searching && (
        <NoFavorites>
          Nothing starred yet. Choose All, then tap the star on an exam to keep it here.
        </NoFavorites>
      )}
      {searching && shown.length === 0 && (
        <p
          data-testid="no-exam-matches"
          className="rounded-card border border-dashed border-border-strong bg-surface/55 p-4 text-ui text-text-muted backdrop-blur-md"
        >
          No exam matches "{query.trim()}". Search looks at the title, the course and what the exam
          covers.
        </p>
      )}

      {recent.length > 0 && (
        <section aria-labelledby="recent-exams" className="space-y-3" data-testid="recent-exams">
          <h2
            id="recent-exams"
            className="text-label font-semibold uppercase tracking-wide text-text-muted"
          >
            Recents
          </h2>
          <ul className="flex gap-3 overflow-x-auto pb-1 md:grid md:grid-cols-2 md:overflow-visible xl:grid-cols-3">
            {recent.map((e) => (
              <li key={e.id} className="min-w-64 md:min-w-0">
                <button
                  type="button"
                  data-testid="recent-exam"
                  onClick={() => {
                    const card = document.getElementById(`exam-${e.id}`);
                    card?.scrollIntoView({ behavior: "smooth", block: "center" });
                    card?.focus({ preventScroll: true });
                  }}
                  className="block w-full rounded-card text-left focus-visible:outline-offset-2"
                >
                  <Card padding="sm" interactive className="flex min-h-16 items-center gap-3">
                    <ClipboardList size={18} aria-hidden className="shrink-0 text-text-muted" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{e.title}</span>
                      <span className="block truncate text-ui text-text-muted">{e.course}</span>
                    </span>
                  </Card>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {exams.length > 0 &&
        shownCourses.map((course) => (
          <section key={course} aria-labelledby={`course-${course}`} className="space-y-3">
            <h2
              id={`course-${course}`}
              className="text-label font-semibold uppercase tracking-wide text-text-muted"
            >
              {course}
            </h2>
            <ul className="grid gap-4 lg:grid-cols-2">
              {shown
                .filter((e) => e.course === course)
                .map((e) => (
                  <li key={e.id}>
                    <Card
                      padding="lg"
                      className="h-full space-y-4"
                      data-testid="exam-card"
                      id={`exam-${e.id}`}
                      tabIndex={-1}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-title font-semibold">{e.title}</h3>
                          <p className="text-ui text-text-muted">
                            {formatDay(e.date, { year: "numeric" })}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <IconButton
                            aria-label={`Edit ${e.title}`}
                            data-tip="Edit"
                            data-testid="edit-exam"
                            onClick={() => setEditing(e)}
                          >
                            <Pencil size={18} />
                          </IconButton>
                          <FavoriteStar
                            name={e.title}
                            on={starred(e)}
                            onToggle={() => examStars.set(e.id, !starred(e))}
                          />
                        </div>
                      </div>
                      <ul className="flex flex-wrap gap-2" aria-label="Content">
                        {e.coverage.map((c) => (
                          <li key={c.id}>
                            <Badge tone="neutral">
                              {c.title} · {c.questionCount}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                      <ProgressLine exam={e} />
                      <div className="flex flex-wrap gap-2">
                        {e.inProgress && onContinue ? (
                          // One left unfinished: set up a new one in its place (first, on the left), or pick it up.
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              data-testid="practise-exam"
                              aria-label={`Start a new practice exam for ${e.title}`}
                              onClick={() => {
                                touch(e.id);
                                onPractice(e);
                              }}
                            >
                              <Plus size={16} aria-hidden /> New
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              data-testid="continue-exam"
                              onClick={() => {
                                touch(e.id);
                                onContinue(e.inProgress?.sessionId as string);
                              }}
                            >
                              <Play size={16} aria-hidden /> Continue{" "}
                              <span className="tabular-nums opacity-80">
                                {e.inProgress.answered}/{e.inProgress.total}
                              </span>
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            data-testid="practise-exam"
                            onClick={() => {
                              touch(e.id);
                              onPractice(e);
                            }}
                          >
                            <GraduationCap size={16} aria-hidden /> Practice
                          </Button>
                        )}
                        <Button
                          variant="ghostDanger"
                          size="sm"
                          className="ml-auto"
                          onClick={() => setDeleting(e)}
                          aria-label={`Delete ${e.title}`}
                        >
                          Delete
                        </Button>
                      </div>
                    </Card>
                  </li>
                ))}
            </ul>
          </section>
        ))}

      <ExamForm
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        exam={editing && editing !== "new" ? editing : undefined}
        courses={courses}
        loadCourses={loadCourses}
        pickNodes={pickNodes}
        onSave={save}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.title ?? "this exam"}?`}
        description="The exam and its coverage are removed. Your questions and answers are not affected."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        onConfirm={async () => {
          if (deleting) {
            await api.deleteExam(deleting.id);
            examStars.set(deleting.id, false);
          }
          setDeleting(null);
          await reload();
        }}
      />
    </div>
  );
}
