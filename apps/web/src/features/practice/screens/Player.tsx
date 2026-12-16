import { Check, Copy, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, IconButton } from "../../../components/ui/button";
import { ConfirmDialog } from "../../../components/ui/dialog";
import { Notice } from "../../../components/ui/notice";
import { ProgressBar } from "../../../components/ui/progress";
import { LiveRegion, Spinner } from "../../../components/ui/states";
import { useHotkey } from "../../hotkeys";
import { AnswerFor, type Draft, isReady, SELF_SUBMITTING, toAnswer } from "../answers";
import { copyText, questionText } from "../lib/copyText";
import { useActiveTimer, useSteadyCentre, useVisibleHeight } from "../lib/hooks";
import type {
  Answer,
  PracticeStore,
  QuestionOutcome,
  SessionResults,
  SessionState,
  SourceCitation,
} from "../types";
import { PracticeApiError, TYPE_LABELS } from "../types";
import { announcement, FeedbackPanel } from "../ui/Feedback";
import { FocusAidsButton, useFocusAids, useReadAloud } from "../ui/FocusAids";
import { forgetHighlights, useHighlights } from "../ui/Highlights";
import { QUIET } from "../ui/quiet";
import { SaveToggle } from "../ui/SaveToggle";

export interface PlayerProps {
  store: PracticeStore;
  sessionId: string;
  /** Called when she leaves with the session still open (it can be resumed). */
  onExit: () => void;
  onFinished: (results: SessionResults) => void;
  onOpenSource?: (citation: SourceCitation) => void;
  onAskQuestion?: ((questionId: string) => void) | undefined;
  /** True while a session is on screen, so the shell can guard its own navigation. */
  onActiveChange?: (active: boolean) => void;
}

type Phase = "loading" | "answering" | "feedback" | "finishing";

/**
 * One size for everything she presses on this screen (Alex, 2026-11-17): 44px on every layout, the
 * same outlined look, so the bar and the foot of the screen read as one set of controls.
 */
const SIZE = "xl:min-h-11";
const ICON_SIZE = "xl:size-11";
/** The side padding of the one column the bar, the question and the foot of the screen all share. */
const COLUMN = "px-4 md:px-6";

/** The words of a question, for reading aloud. */
function wordingOf(question: unknown): string {
  const q = (question ?? {}) as { prompt?: unknown; vignette?: unknown; front?: unknown };
  for (const part of [q.prompt, q.vignette, q.front]) {
    if (typeof part === "string" && part.trim()) return part;
  }
  return "";
}

export function Player({
  store,
  sessionId,
  onExit,
  onFinished,
  onOpenSource,
  onAskQuestion,
  onActiveChange,
}: PlayerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const feedbackRef = useRef<HTMLElement>(null);
  useVisibleHeight(rootRef);

  // The parent may pass new function props on every render; keep the latest without re-running effects.
  const cb = useRef({ onFinished, onActiveChange });
  cb.current = { onFinished, onActiveChange };

  const [session, setSession] = useState<SessionState | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [outcome, setOutcome] = useState<QuestionOutcome | null>(null);
  const [paused, setPaused] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  const current = session?.current ?? null;
  const [aids, setAids] = useFocusAids();
  const readAloud = useReadAloud(wordingOf(current));
  const elapsed = useActiveTimer(
    current ? `${sessionId}:${current.index}` : "none",
    paused || phase !== "answering",
  );

  const finish = useCallback(async () => {
    setPhase("finishing");
    try {
      const results = await store.finishSession(sessionId);
      // Highlights last as long as the session: once it is finished they are gone.
      forgetHighlights(sessionId);
      cb.current.onFinished(results);
    } catch (e) {
      setError(messageOf(e));
      setPhase("answering");
    }
  }, [sessionId, store]);

  const enter = useCallback(
    (s: SessionState) => {
      setSession(s);
      setDraft(null);
      setOutcome(null);
      setError(null);
      if (!s.current || s.status === "finished") {
        void finish();
        return;
      }
      setPhase("answering");
      window.setTimeout(() => mainRef.current?.focus({ preventScroll: true }), 0);
    },
    [finish],
  );

  useEffect(() => {
    let live = true;
    store.getSession(sessionId).then(
      (s) => live && enter(s),
      (e) => live && setError(messageOf(e)),
    );
    return () => {
      live = false;
    };
  }, [store, sessionId, enter]);

  useEffect(() => {
    cb.current.onActiveChange?.(true);
    return () => cb.current.onActiveChange?.(false);
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  /**
   * Record an answer, or giving up, and show the feedback. Giving up clears whatever she had
   * started, so nothing is marked as her answer and only the correct one shows.
   */
  const settle = useCallback(
    async (send: (index: number, ms: number) => Promise<QuestionOutcome>, clearDraft: boolean) => {
      if (!current) return;
      setBusy(true);
      setError(null);
      try {
        const out = await send(current.index, elapsed());
        if (clearDraft) setDraft(null);
        setOutcome(out);
        setPhase("feedback");
        setMessage(announcement(out, current.type));
        setSession((s) =>
          s
            ? {
                ...s,
                answered: s.answered + 1,
                items: s.items.map((it) =>
                  it.index === current.index ? { ...it, status: "answered" } : it,
                ),
              }
            : s,
        );
        window.setTimeout(() => feedbackRef.current?.focus(), 30);
      } catch (e) {
        setError(messageOf(e));
      } finally {
        setBusy(false);
      }
    },
    [current, elapsed],
  );

  const submit = useCallback(
    async (override?: Answer) => {
      if (!current || busy || phase !== "answering") return;
      const answer =
        override ?? (draft && isReady(current, draft) ? toAnswer(current, draft) : null);
      if (!answer) return;
      await settle((index, ms) => store.submitAnswer(sessionId, index, answer, ms), false);
    },
    [busy, current, draft, phase, sessionId, settle, store],
  );

  // See the answer without typing anything. It counts as a miss. Flashcards and free responses
  // have their own way to show the answer, so they do not offer this.
  const giveUp = useCallback(async () => {
    if (!current || busy || phase !== "answering" || SELF_SUBMITTING.has(current.type)) return;
    await settle((index, ms) => store.giveUp(sessionId, index, ms), true);
  }, [busy, current, phase, sessionId, settle, store]);

  const next = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      enter(await store.getSession(sessionId));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }, [busy, enter, sessionId, store]);

  const skip = useCallback(async () => {
    if (!current || busy || phase !== "answering") return;
    setBusy(true);
    try {
      enter(await store.skip(sessionId, current.index));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }, [busy, current, enter, phase, sessionId, store]);

  const leave = useCallback(() => {
    onExit();
  }, [onExit]);

  // Enter continues; Escape pauses. Buttons and fields keep their own Enter.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="alertdialog"]') || paused) {
        if (paused && e.key === "Escape") setPaused(false);
        return;
      }
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      // Inside an open panel (the focus aids), keys belong to the panel: Escape closes it, nothing more.
      if (t?.closest?.('[role="dialog"]')) return;
      if (e.key === "Escape") {
        if (tag !== "TEXTAREA" && tag !== "INPUT") setPaused(true);
        return;
      }
      if (e.key !== "Enter" || e.shiftKey || e.metaKey || e.ctrlKey || e.isComposing) return;
      const choice =
        tag === "INPUT" && ["radio", "checkbox"].includes((t as HTMLInputElement).type);
      if (
        !choice &&
        (tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "BUTTON" ||
          tag === "A" ||
          tag === "SELECT")
      )
        return;
      if (phase === "feedback") {
        e.preventDefault();
        void next();
      } else if (phase === "answering" && current && !SELF_SUBMITTING.has(current.type)) {
        e.preventDefault();
        void submit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, next, paused, phase, submit]);

  // Skip by key (features/hotkeys/registry.ts, "Practice"), while the Skip button is there.
  useHotkey("practice.skip", () => void skip(), {
    enabled: phase === "answering" && !paused && !!session && !session.onlySkippedLeft,
  });

  // Highlighting words in the question, kept per question for this session (ui/Highlights.tsx).
  const questionKey = current ? `${current.index}:${current.questionId}` : null;
  const highlights = useHighlights(mainRef, sessionId, questionKey);
  // The question sits in the middle of the space, and stays put when feedback opens under it.
  useSteadyCentre(mainRef, questionRef, questionKey);

  if (!session && error) {
    return (
      <Shell rootRef={rootRef}>
        <div className="mx-auto w-full max-w-xl p-6">
          <Notice tone="danger">{error}</Notice>
          <Button className="mt-4" onClick={onExit}>
            Back
          </Button>
        </div>
      </Shell>
    );
  }
  if (!session || !current) {
    return (
      <Shell rootRef={rootRef}>
        <Spinner label={phase === "finishing" ? "Finishing up" : "Loading your session"} />
      </Shell>
    );
  }

  async function copyQuestion() {
    if (!current) return;
    const ok = await copyText(
      questionText({
        question: current,
        scopeLabel: session?.scopeLabel,
        answer: draft,
        outcome,
      }),
    );
    setCopied(ok ? "yes" : "no");
    setMessage(ok ? "Question copied." : "The question could not be copied.");
    window.setTimeout(() => setCopied(null), 2000);
  }

  const selfSubmitting = SELF_SUBMITTING.has(current.type);
  const moreAfter = session.items.some((it) => it.status !== "answered");
  const wide = current.type === "case" || current.type === "matching";
  const ready = isReady(current, draft);
  const position = current.index + 1;

  return (
    <Shell rootRef={rootRef}>
      <header
        data-calm={aids.calm || undefined}
        className="pr-bar shrink-0 border-b border-border bg-bg pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <div
          className={`mx-auto flex w-full items-center gap-2 ${COLUMN} ${wide ? "max-w-5xl" : "max-w-2xl"}`}
        >
          <IconButton
            label="Leave this session"
            data-testid="leave"
            onClick={() => setLeaveOpen(true)}
            className={ICON_SIZE}
          >
            <X size={20} />
          </IconButton>
          <div className="min-w-0 flex-1 text-center">
            <p className="pr-count truncate text-ui font-semibold" data-testid="position">
              Question {position} of {session.total}
            </p>
            <p className="truncate text-caption text-text-muted">{session.scopeLabel}</p>
          </div>
          <FocusAidsButton
            aids={aids}
            onChange={setAids}
            readAloud={readAloud}
            className={ICON_SIZE}
          />
          <Button
            variant="secondary"
            className={SIZE}
            data-testid="pause"
            onClick={() => setPaused(true)}
          >
            Pause
          </Button>
          {session.answered > 0 && moreAfter && (
            <Button
              variant="secondary"
              className={`hidden sm:inline-flex ${SIZE}`}
              onClick={() => setFinishOpen(true)}
            >
              Finish
            </Button>
          )}
        </div>
        <div
          className={`pr-count mx-auto mt-2 w-full ${COLUMN} ${wide ? "max-w-5xl" : "max-w-2xl"}`}
        >
          <ProgressBar
            size="sm"
            value={session.answered}
            max={session.total}
            label={`${session.answered} of ${session.total} answered`}
          />
        </div>
      </header>

      <div
        ref={mainRef}
        tabIndex={-1}
        data-fills-pane
        // A column, so the question can be centred with auto margins: when it is taller than the space
        // the margins are zero and it starts at the top and scrolls (centring with align-items would cut
        // off its top instead).
        className="pr-scroll relative flex min-h-0 flex-1 flex-col overflow-y-auto outline-none"
        data-testid="player-main"
        data-text={aids.text}
        data-spacing={aids.spacing || undefined}
        onPointerMove={
          aids.ruler
            ? (e) => {
                const box = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty("--pr-ruler", `${e.clientY - box.top}px`);
              }
            : undefined
        }
      >
        {aids.ruler && !paused ? (
          <div aria-hidden className="pr-ruler" data-testid="ruler" />
        ) : null}
        <div
          ref={questionRef}
          className={`mx-auto my-auto w-full shrink-0 px-4 pb-10 pt-6 md:px-6 md:pt-10 ${wide ? "max-w-5xl" : "max-w-2xl"}`}
          aria-hidden={paused}
          inert={paused}
          data-testid="player"
          data-session={sessionId}
          data-qtype={current.type}
          data-question-id={current.questionId}
          data-index={current.index}
          data-phase={phase}
        >
          <div className="mb-5 flex flex-wrap items-center gap-2 text-label text-text-muted">
            <span className="font-semibold uppercase tracking-wide">
              {TYPE_LABELS[current.type]}
            </span>
            {current.index > 0 && session.skipped > 0 && null}
            {/* Negative margins: the buttons are taller than the label line, and must not push the
                question down. */}
            <div className="-my-3 ml-auto flex items-center gap-1 xl:-my-1.5">
              {highlights.count > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className={QUIET}
                  data-testid="highlight-clear"
                  onClick={highlights.clear}
                >
                  Clear marks
                </Button>
              )}
              {/* The question, her answer and (once graded) the result and explanation, as text to
                  paste into an AI chat for a fuller explanation. */}
              <Button
                variant="ghost"
                size="sm"
                className={QUIET}
                data-testid="copy-question"
                data-tip={
                  outcome
                    ? "Copy the question, your answer and the explanation"
                    : "Copy the question and your answer so far"
                }
                onClick={() => void copyQuestion()}
              >
                {copied === "yes" ? (
                  <Check size={15} aria-hidden />
                ) : (
                  <Copy size={15} aria-hidden />
                )}
                {copied === "yes" ? "Copied" : copied === "no" ? "Could not copy" : "Copy"}
              </Button>
              <SaveToggle
                store={store}
                questionId={current.questionId}
                saved={current.saved}
                onError={setError}
                onChange={(saved) =>
                  setMessage(saved ? "Question saved for later." : "Question removed from saved.")
                }
              />
            </div>
          </div>
          <AnswerFor
            question={current}
            draft={draft}
            onChange={setDraft}
            disabled={phase !== "answering" || busy}
            result={outcome?.result ?? null}
            partExplanations={outcome?.partExplanations}
            reveal={(partIndex) => store.reveal(sessionId, current.index, partIndex)}
            onCommit={(a) => void submit(a)}
            onSubmitRequest={() => void submit()}
          />
          {error && (
            <Notice tone="danger" className="mt-5">
              {error}
            </Notice>
          )}
          {outcome && (
            <div className="mt-8">
              <FeedbackPanel
                ref={feedbackRef}
                outcome={outcome}
                celebrate
                type={current.type}
                onOpenSource={onOpenSource}
                onAsk={onAskQuestion ? () => onAskQuestion(current.questionId) : undefined}
              />
            </div>
          )}
        </div>
        {paused && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Paused"
            className="anim-fade absolute inset-0 grid place-items-center bg-bg p-6"
          >
            <div className="max-w-sm space-y-4 rounded-panel border border-border bg-surface p-8 text-center shadow-card">
              <h2 className="font-display text-heading font-semibold">Paused</h2>
              <p className="text-text-muted">Your place is saved and the timer is stopped.</p>
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                data-testid="resume"
                autoFocus
                onClick={() => setPaused(false)}
              >
                Resume
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* The same column as the question above it (same width, same side padding), so Skip lines up with
          the question's left edge and Check answer with its right. */}
      <footer className="shrink-0 border-t border-border bg-bg pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <div
          className={`mx-auto flex w-full items-center gap-2 ${COLUMN} ${wide ? "max-w-5xl" : "max-w-2xl"}`}
        >
          {phase === "answering" ? (
            <>
              {session.onlySkippedLeft ? (
                <Button variant="secondary" className={SIZE} onClick={() => setFinishOpen(true)}>
                  Finish
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  className={SIZE}
                  data-testid="skip"
                  hotkey="practice.skip"
                  disabled={busy}
                  onClick={() => void skip()}
                >
                  Skip
                </Button>
              )}
              {!selfSubmitting && (
                <Button
                  variant="secondary"
                  className={SIZE}
                  data-testid="give-up"
                  data-tip="Show the answer. It counts as missed."
                  disabled={busy}
                  onClick={() => void giveUp()}
                >
                  Give up
                </Button>
              )}
              {!selfSubmitting && (
                <Button
                  variant="primary"
                  className={`ml-auto min-w-40 flex-1 sm:flex-none ${SIZE}`}
                  data-testid="submit"
                  disabled={!ready || busy}
                  onClick={() => void submit()}
                >
                  {current.type === "case" ? "Check answers" : "Check answer"}
                </Button>
              )}
            </>
          ) : (
            <Button
              variant="primary"
              className={`ml-auto w-full sm:w-auto sm:min-w-48 ${SIZE}`}
              data-testid="next"
              disabled={busy || phase === "finishing"}
              onClick={() => void next()}
            >
              {moreAfter ? "Next question" : "See results"}
            </Button>
          )}
        </div>
      </footer>

      {!paused && highlights.toolbar}
      <LiveRegion message={message} testId="announcer" />
      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title="Leave this session?"
        description="Your answers so far are saved. You can pick up where you left off from the start screen."
        confirmLabel="Leave"
        cancelLabel="Keep going"
        onConfirm={() => {
          setLeaveOpen(false);
          leave();
        }}
      />
      <ConfirmDialog
        open={finishOpen}
        onOpenChange={setFinishOpen}
        title="Finish now?"
        description="Questions you have not answered will be left out of the results."
        confirmLabel="Finish and see results"
        cancelLabel="Keep going"
        onConfirm={() => {
          setFinishOpen(false);
          void finish();
        }}
      />
    </Shell>
  );
}

function Shell({
  rootRef,
  children,
}: {
  rootRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  // Rendered on the body, not where the screen is mounted: on a phone the app shell wraps each page in
  // an element with a view-transition-name, which holds `fixed` children inside it and under the tab
  // bar, so "Check answer" sat behind the tab bar and could not be tapped.
  return createPortal(
    <div
      ref={rootRef}
      className="pr-root fixed inset-x-0 z-(--z-dock) flex flex-col bg-bg"
      style={{ top: "var(--pr-vt, 0px)", height: "var(--pr-vh, 100dvh)" }}
      data-testid="player-shell"
    >
      {children}
    </div>,
    document.body,
  );
}

function messageOf(e: unknown): string {
  if (e instanceof PracticeApiError) return e.message;
  return e instanceof Error ? e.message : "Something went wrong. Try again.";
}
