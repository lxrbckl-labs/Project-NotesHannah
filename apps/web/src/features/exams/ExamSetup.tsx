import { ArrowLeft, Minus, Play, Plus, Save, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "../../components/ui/button";
import { Card, CardTitle } from "../../components/ui/card";
import { ConfirmDialog } from "../../components/ui/dialog";
import { Notice } from "../../components/ui/notice";
import { PageHeader } from "../../components/ui/page-header";
import { ProgressBar } from "../../components/ui/progress";
import { Spinner } from "../../components/ui/states";
import { cn } from "../../lib/cn";
import { type QuestionMix, type QuestionType, TYPE_LABELS } from "../practice/types";
import { type Counts, EXAM_TYPES, fit, MAX_EXAM_LENGTH, mixWords, suggest, total } from "./mix";
import type { ExamSummary, ExamsApi, ExamSetup as SavedSetup } from "./types";

/** One piece of a count's bar: the same compact square for All, fewer, the count and more. */
const STEP =
  "inline-flex h-9 min-w-9 w-9 shrink-0 items-center justify-center rounded-inline text-text-muted hover:bg-surface hover:text-text disabled:pointer-events-none disabled:opacity-40 xl:h-7 xl:min-w-7 xl:w-7";

/**
 * The page before a practice exam: how many questions of each type it asks, so it can be shaped
 * like the real one. A setup can be saved for the class and used again on its other exams.
 */
export function ExamSetup({
  api,
  exam,
  onBack,
  onStart,
  onContinue,
}: {
  api: ExamsApi;
  exam: ExamSummary;
  onBack: () => void;
  /** Start a practice exam with this mix (replacing the one in progress, if there is one). */
  onStart: (mix: QuestionMix) => Promise<void> | void;
  /** Go back into the practice exam she left unfinished, instead of starting a new one. */
  onContinue?: (sessionId: string) => void;
}) {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [saved, setSaved] = useState<SavedSetup[]>([]);
  const [mix, setMix] = useState<QuestionMix>({});
  const [applied, setApplied] = useState<string | null>(null);
  const [short, setShort] = useState<QuestionType[]>([]);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<SavedSetup | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([api.examCounts(exam.id), api.listSetups(exam.id)]).then(
      ([c, s]) => {
        if (!live) return;
        setCounts(c);
        setSaved(s);
        setMix(suggest(c));
      },
      (e) => live && setProblem(e instanceof Error ? e.message : "Could not load this exam."),
    );
    return () => {
      live = false;
    };
  }, [api, exam.id]);

  if (!counts) {
    return (
      <div data-testid="exam-setup">
        <BackButton onBack={onBack} />
        {problem ? <Notice tone="danger">{problem}</Notice> : <Spinner label="Loading the exam" />}
      </div>
    );
  }

  const sum = total(mix);
  const available = EXAM_TYPES.reduce((n, t) => n + counts[t], 0);
  const room = MAX_EXAM_LENGTH - sum;
  const missing = EXAM_TYPES.filter((t) => counts[t] === 0);
  const set = (t: QuestionType, n: number) => {
    const others = sum - (mix[t] ?? 0);
    const value = Math.max(0, Math.min(Math.round(n) || 0, counts[t], MAX_EXAM_LENGTH - others));
    setMix((m) => ({ ...m, [t]: value }));
    setApplied(null);
    setShort([]);
  };
  const use = (s: SavedSetup) => {
    const fitted = fit(s.mix, counts);
    setMix(fitted.mix);
    setShort(fitted.short);
    setApplied(s.id);
    setName(s.name);
  };
  const run = async (work: () => Promise<void>, failed: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : failed);
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const kept = Object.fromEntries(Object.entries(mix).filter(([, n]) => (n ?? 0) > 0));
      const s = await api.saveSetup(exam.id, name.trim(), kept);
      setSaved((list) =>
        [...list.filter((x) => x.id !== s.id && x.name !== s.name), s].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      setApplied(s.id);
    }, "Could not save the setup.");

  return (
    <div className="space-y-6" data-testid="exam-setup">
      {/* One row at the top: back on the left, start on the right. */}
      <div className="flex items-center justify-between gap-3">
        <BackButton onBack={onBack} />
        <Button
          variant="primary"
          size="sm"
          disabled={busy || sum === 0}
          onClick={() => void run(async () => void (await onStart(mix)), "Could not start.")}
          data-testid="start-exam"
        >
          <Play size={16} aria-hidden /> Start ({sum})
        </Button>
      </div>
      <PageHeader
        eyebrow={exam.course}
        title={exam.title}
        description="Choose how many questions of each kind, so practice is shaped like the real exam."
      />
      {problem && <Notice tone="danger">{problem}</Notice>}
      {exam.inProgress && (
        // The one left unfinished: a link back into it, with how far along it is. Starting a new
        // one below replaces it.
        <div className="space-y-1.5" data-testid="setup-replaces">
          <p className="text-ui text-text-muted">
            {onContinue ? (
              <button
                type="button"
                data-testid="setup-continue"
                onClick={() => setLeaving(true)}
                className="font-medium text-accent underline underline-offset-2 hover:brightness-110"
              >
                Continue your exam in progress
              </button>
            ) : (
              "An exam is in progress"
            )}{" "}
            · {exam.inProgress.answered} of {exam.inProgress.total} answered
          </p>
          <ProgressBar
            size="sm"
            value={exam.inProgress.answered}
            max={Math.max(1, exam.inProgress.total)}
            label={`${exam.inProgress.answered} of ${exam.inProgress.total} answered`}
          />
        </div>
      )}

      {saved.length > 0 && (
        <section aria-labelledby="saved-setups" className="space-y-2">
          <h2 id="saved-setups" className="text-label font-semibold uppercase text-text-muted">
            Saved for {exam.course}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {saved.map((s) => (
              <li
                key={s.id}
                className={cn(
                  "flex items-center rounded-control border",
                  applied === s.id ? "border-accent bg-accent-soft text-accent" : "border-border",
                )}
              >
                <button
                  type="button"
                  data-testid="saved-setup"
                  aria-pressed={applied === s.id}
                  data-tip={mixWords(s.mix, TYPE_LABELS)}
                  onClick={() => use(s)}
                  className="min-h-11 rounded-control px-3 text-ui font-medium xl:min-h-9"
                >
                  {s.name} <span className="text-text-muted">· {total(s.mix)}</span>
                </button>
                <IconButton
                  size="sm"
                  aria-label={`Delete the setup ${s.name}`}
                  onClick={() => setRemoving(s)}
                >
                  <X size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card padding="lg" as="section" aria-labelledby="setup-questions">
        <CardTitle id="setup-questions" title="Questions" />
        {available === 0 ? (
          <p className="text-ui text-text-muted">
            This exam's material has no questions yet. Ask an agent to write some, or add lectures
            that have them.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {EXAM_TYPES.filter((t) => counts[t] > 0).map((t) => {
              const n = mix[t] ?? 0;
              const has = counts[t];
              return (
                <li
                  key={t}
                  data-testid="setup-type"
                  data-type={t}
                  className="flex items-center gap-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{TYPE_LABELS[t]}</p>
                    <p className="text-ui text-text-muted">{has} available</p>
                  </div>
                  {/* One small bar, every piece the same compact size: All, fewer, the count, more. */}
                  <div
                    role="toolbar"
                    aria-label={`${TYPE_LABELS[t]} count`}
                    className="flex shrink-0 items-center gap-0.5 rounded-control border border-border bg-surface-muted p-0.5"
                  >
                    <button
                      type="button"
                      disabled={n === Math.min(has, n + room)}
                      onClick={() => set(t, has)}
                      className={cn(STEP, "w-auto px-2 text-label font-medium xl:w-auto")}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      aria-label={`One fewer ${TYPE_LABELS[t]}`}
                      disabled={n === 0}
                      onClick={() => set(t, n - 1)}
                      className={STEP}
                    >
                      <Minus size={14} aria-hidden />
                    </button>
                    {/* Text, not a number field: no spinner arrows, and the arrow keys do nothing. */}
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`How many ${TYPE_LABELS[t]}`}
                      data-testid="setup-count"
                      value={n}
                      onChange={(event) => set(t, Number(event.target.value.replace(/\D/g, "")))}
                      onFocus={(event) => event.target.select()}
                      className={cn(
                        STEP,
                        "bg-surface text-center text-label tabular-nums text-text outline-none! ring-accent focus:ring-1",
                      )}
                    />
                    <button
                      type="button"
                      aria-label={`One more ${TYPE_LABELS[t]}`}
                      disabled={n >= has || room <= 0}
                      onClick={() => set(t, n + 1)}
                      className={STEP}
                    >
                      <Plus size={14} aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {available > 0 && missing.length > 0 && (
          <p className="mt-3 text-ui text-text-muted" data-testid="setup-missing">
            Not in this exam's material:{" "}
            {missing.map((t) => TYPE_LABELS[t].toLowerCase()).join(", ")}.
          </p>
        )}
        {short.length > 0 && (
          <div data-testid="setup-short" className="mt-3">
            <Notice tone="info">
              This exam has fewer {short.map((t) => TYPE_LABELS[t].toLowerCase()).join(", ")} than
              that setup asks for, so it uses what there is.
            </Notice>
          </div>
        )}
        {/* Part of the card: name these counts and keep them for the class. */}
        {available > 0 && (
          <div
            role="toolbar"
            aria-label="Save this setup"
            data-testid="setup-bar"
            className="mt-4 flex flex-wrap items-center gap-1 rounded-card border border-border bg-surface-muted p-1"
          >
            <label className="flex min-h-11 min-w-0 flex-1 basis-48 items-center gap-1.5 rounded-control bg-surface px-2.5 text-text-muted ring-accent focus-within:text-text focus-within:ring-1 xl:min-h-8">
              <input
                aria-label={`Name this setup for ${exam.course}`}
                placeholder="Name this setup, e.g. Midterm"
                maxLength={60}
                value={name}
                onChange={(event) => setName(event.target.value)}
                data-testid="setup-name"
                className="w-full min-w-0 bg-transparent text-ui text-text outline-none! placeholder:text-text-muted"
              />
            </label>
            <button
              type="button"
              disabled={busy || sum === 0 || !name.trim()}
              onClick={() => void save()}
              data-testid="save-setup"
              data-tip={`Keep it for every ${exam.course} exam`}
              // Lit in the accent once there is a name and something to save, grey until then.
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control bg-accent-soft px-2.5 text-label font-medium text-accent hover:brightness-110 disabled:pointer-events-none disabled:bg-transparent disabled:text-text-muted disabled:opacity-50 xl:min-h-8"
            >
              <Save size={16} aria-hidden /> Save
            </button>
          </div>
        )}
      </Card>

      {/* Leaving for the exam in progress: asked first, since this page's counts are not kept. */}
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Leave this page?"
        description={`You will go back into the exam in progress (${exam.inProgress?.answered ?? 0} of ${exam.inProgress?.total ?? 0} answered). The counts set here are not kept.`}
        confirmLabel="Continue"
        cancelLabel="Cancel"
        onConfirm={() => {
          setLeaving(false);
          if (exam.inProgress) onContinue?.(exam.inProgress.sessionId);
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Delete the setup ${removing?.name ?? ""}?`}
        description={`It is removed for every ${exam.course} exam. Exams you already sat are not affected.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        onConfirm={async () => {
          if (!removing) return;
          const gone = removing;
          await run(async () => {
            await api.deleteSetup(gone.id);
            setSaved((list) => list.filter((x) => x.id !== gone.id));
            if (applied === gone.id) setApplied(null);
          }, "Could not delete the setup.");
          setRemoving(null);
        }}
      />
    </div>
  );
}

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <Button variant="ghost" size="sm" onClick={onBack} data-testid="setup-back">
      <ArrowLeft size={16} aria-hidden /> Exams
    </Button>
  );
}
