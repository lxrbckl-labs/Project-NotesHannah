import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "../../components/ui/notice";
import { SectionBar, SectionBarScope, TABS_IN_BAR } from "../../components/ui/section-bar";
import { ScrollCue, segmentItemClass } from "../../components/ui/segmented";
import { Subheader } from "../../components/ui/subheader";
import { CardSets, SetPage, Study } from "../cards";
import type { CardSet } from "../cards/types";
import { ExamPlanner, ExamSetup, UpcomingExamsCard } from "../exams";
import type { ExamSummary, PickNodes } from "../exams/types";
import "./practice.css";
import { Cards } from "./screens/Cards";
import { Notebook } from "./screens/Notebook";
import { Player } from "./screens/Player";
import { Results } from "./screens/Results";
import { Start } from "./screens/Start";
import { WeakAreas } from "./screens/WeakAreas";
import {
  type PracticeStore,
  QUESTION_TYPES,
  type SessionResults,
  type SessionScope,
  type SourceCitation,
} from "./types";

export type PracticeView = "start" | "cards" | "notebook" | "weak" | "exams";

const NAV: { view: PracticeView; label: string }[] = [
  { view: "start", label: "Practice" },
  { view: "cards", label: "Cards" },
  { view: "notebook", label: "Notebook" },
  { view: "weak", label: "Weak areas" },
  { view: "exams", label: "Exams" },
];

export interface PracticeAppProps {
  /** Where data comes from. The shell injects the HTTP store; the demo injects the mock. */
  store: PracticeStore;
  /** The lecture or folder she is looking at, offered first on the start screen. */
  currentNodeId?: string | null;
  /** The shell's lecture/folder picker, used by the exam planner. */
  pickNodes: PickNodes;
  /** Open a cited source page (called with the citation from a result). */
  onOpenSource?: (citation: SourceCitation) => void;
  /** Ask an agent about the question on screen (the shell opens its request composer). */
  onAskQuestion?: ((questionId: string) => void) | undefined;
  /** Ask an agent to write cards for a flashcard set (the shell opens its request composer). */
  onGenerateCards?: ((set: CardSet) => void) | undefined;
  /** Controlled view; omit to let the module keep it. */
  view?: PracticeView;
  onViewChange?: (view: PracticeView) => void;
  /** True while a session is on screen, so the shell can guard its own navigation. */
  onActiveChange?: (active: boolean) => void;
  /** Open straight into this session (a link to /practice/session/:id). */
  initialSessionId?: string | undefined;
  /** Start a session on this scope at once ("Practise this"). */
  autoStart?: SessionScope | undefined;
  /** Start a session of this one question at once (the "Open" of a question placed in a lecture). */
  autoStartQuestionId?: string | undefined;
  className?: string;
}

type Mode =
  | { kind: "browse" }
  | { kind: "play"; sessionId: string }
  /** The page before a practice exam: what it asks, type by type. */
  | { kind: "setup"; exam: ExamSummary }
  /** One flashcard set: its cards, written and edited in place. */
  | { kind: "set"; setId: string }
  /** Flipping through a set. */
  | { kind: "study"; setId: string; starredOnly: boolean }
  | { kind: "results"; results: SessionResults };

/**
 * The whole practice experience: start screen, session player, results, flashcards, notebook,
 * weak areas and the exam planner. Mount it in the main area; the player takes the full screen.
 */
export function PracticeApp({
  store,
  currentNodeId,
  pickNodes,
  onOpenSource,
  onAskQuestion,
  onGenerateCards,
  view: controlledView,
  onViewChange,
  onActiveChange,
  initialSessionId,
  autoStart,
  autoStartQuestionId,
  className = "",
}: PracticeAppProps) {
  const [ownView, setOwnView] = useState<PracticeView>("start");
  const view = controlledView ?? ownView;
  const setView = useCallback(
    (v: PracticeView) => {
      setOwnView(v);
      onViewChange?.(v);
    },
    [onViewChange],
  );
  const [mode, setMode] = useState<Mode>(() =>
    initialSessionId ? { kind: "play", sessionId: initialSessionId } : { kind: "browse" },
  );
  const [refresh, setRefresh] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const bump = () => setRefresh((n) => n + 1);

  const play = (sessionId: string) => {
    setProblem(null);
    setMode({ kind: "play", sessionId });
  };
  const startScope = async (
    scope: SessionScope,
    length = 10,
    formats?: Parameters<PracticeStore["startSession"]>[0]["formats"],
  ) => {
    try {
      const s = await store.startSession({
        scope,
        formats: formats ?? [
          "multiple_choice",
          "select_all",
          "matching",
          "fill_blank",
          "calculation",
          "case",
          "free_response",
        ],
        length,
      });
      if (s.total === 0) {
        setProblem("There is nothing to practice there yet.");
        setMode({ kind: "browse" });
        return;
      }
      play(s.id);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not start a session.");
    }
  };

  /** The one question a lecture's question block points at, as a session of its own. */
  const startQuestion = async (questionId: string) => {
    try {
      const s = await store.startSession({
        scope: { kind: "all" },
        formats: [...QUESTION_TYPES],
        length: 1,
        questionIds: [questionId],
        label: "Practice question",
      });
      if (s.total === 0) {
        setProblem("That question is no longer there. It may have been moved to the trash.");
        setMode({ kind: "browse" });
        return;
      }
      play(s.id);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not open the question.");
    }
  };

  const autoStarted = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: start once, when asked to
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void startScope(autoStart);
  }, [autoStart]);

  const questionStarted = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: start once per question, when asked to
  useEffect(() => {
    if (!autoStartQuestionId || questionStarted.current === autoStartQuestionId) return;
    questionStarted.current = autoStartQuestionId;
    void startQuestion(autoStartQuestionId);
  }, [autoStartQuestionId]);

  if (mode.kind === "play") {
    return (
      <Player
        key={mode.sessionId}
        store={store}
        sessionId={mode.sessionId}
        onOpenSource={onOpenSource}
        onAskQuestion={onAskQuestion}
        onActiveChange={onActiveChange}
        onExit={() => {
          bump();
          setMode({ kind: "browse" });
        }}
        onFinished={(results) => {
          bump();
          setMode({ kind: "results", results });
        }}
      />
    );
  }

  if (mode.kind === "setup") {
    const { exam } = mode;
    return (
      <div
        className={`pr-root mx-auto w-full max-w-3xl px-4 pb-16 pt-5 md:px-8 md:pt-7 ${className}`}
        data-testid="practice-app"
      >
        <ExamSetup
          api={store}
          exam={exam}
          onBack={() => setMode({ kind: "browse" })}
          onContinue={play}
          onStart={async (mix) => {
            const s = await store.startSession({
              scope: { kind: "exam", examId: exam.id },
              formats: [],
              length: 0,
              mix,
            });
            // The new one is in hand: only now do the unfinished ones of this exam give way (there
            // can be more than one, from sessions started on the Practice screen).
            let old = exam.inProgress ?? null;
            for (let i = 0; old && old.sessionId !== s.id && i < 10; i++) {
              await store.abandonSession(old.sessionId);
              const again = (await store.listExams()).find((e) => e.id === exam.id);
              old = again?.inProgress ?? null;
            }
            bump();
            play(s.id);
          }}
        />
      </div>
    );
  }

  if ((mode.kind === "set" || mode.kind === "study") && store.cardSets) {
    const { setId } = mode;
    return (
      <div
        className={`pr-root mx-auto w-full max-w-4xl px-4 pb-16 pt-5 md:px-8 md:pt-7 ${className}`}
        data-testid="practice-app"
      >
        {mode.kind === "set" ? (
          <SetPage
            api={store.cardSets}
            setId={setId}
            onBack={() => {
              bump();
              setMode({ kind: "browse" });
            }}
            onStudy={(set, starredOnly) => setMode({ kind: "study", setId: set.id, starredOnly })}
            onGenerate={onGenerateCards}
            onDeleted={() => {
              bump();
              setMode({ kind: "browse" });
            }}
          />
        ) : (
          <Study
            api={store.cardSets}
            setId={setId}
            starredOnly={mode.starredOnly}
            onBack={() => setMode({ kind: "set", setId })}
          />
        )}
      </div>
    );
  }

  const results = mode.kind === "results" ? mode.results : null;
  const setUp = (exam: ExamSummary) => {
    setProblem(null);
    setMode({ kind: "setup", exam });
  };

  return (
    <SectionBarScope>
      {!results && (
        // The page's subheader, one bar for all five screens: the tabs, then the tools of the screen
        // on show (its search, filter and main action), which each screen hands up with SectionTools.
        <Subheader data-testid="practice-subheader">
          <SectionBar label="Practice sections">
            {/* The items are buttons so each keeps its test id. ScrollCue scrolls the row (fade at the
              cut edge, chosen tab kept in view) when it is too wide. */}
            <ScrollCue>
              <ul className={`inline-grid grid-cols-[repeat(5,auto)] gap-1 ${TABS_IN_BAR}`}>
                {NAV.map((n) => (
                  <li key={n.view}>
                    <button
                      type="button"
                      aria-current={view === n.view ? "page" : undefined}
                      data-testid={`nav-${n.view}`}
                      onClick={() => {
                        setProblem(null);
                        setView(n.view);
                      }}
                      className={`w-full whitespace-nowrap max-sm:px-2 max-sm:text-label ${segmentItemClass(view === n.view, "segment")}`}
                    >
                      {n.label}
                    </button>
                  </li>
                ))}
              </ul>
            </ScrollCue>
          </SectionBar>
        </Subheader>
      )}
      <div
        className={`pr-root mx-auto w-full max-w-6xl px-4 pb-16 pt-5 md:px-8 md:pt-7 ${className}`}
        data-testid="practice-app"
      >
        {problem && (
          <Notice tone="danger" className="mb-5">
            {problem}
          </Notice>
        )}
        {results ? (
          <Results
            store={store}
            results={results}
            onOpenSource={onOpenSource}
            onDone={() => setMode({ kind: "browse" })}
            onOpenNotebook={() => {
              setView("notebook");
              setMode({ kind: "browse" });
            }}
            onRetryMissed={() => void startScope({ kind: "missed" }, 20)}
            onPracticeScope={(scope) => void startScope(scope)}
          />
        ) : view === "start" ? (
          <div className="space-y-8">
            <Start
              store={store}
              currentNodeId={currentNodeId}
              refreshKey={refresh}
              onStarted={(s) => play(s.id)}
              onResume={play}
              onOpenView={setView}
            />
            <UpcomingExamsCard
              api={store}
              refreshKey={refresh}
              onOpenPlanner={() => setView("exams")}
              onPractice={setUp}
            />
          </div>
        ) : view === "cards" ? (
          <div className="space-y-10">
            {store.cardSets && (
              <CardSets
                api={store.cardSets}
                refreshKey={refresh}
                onOpen={(set) => {
                  setProblem(null);
                  setMode({ kind: "set", setId: set.id });
                }}
              />
            )}
            <Cards
              store={store}
              refreshKey={refresh}
              onStarted={(s) => play(s.id)}
              heading={store.cardSets ? "Due for review" : undefined}
            />
          </div>
        ) : view === "notebook" ? (
          <Notebook store={store} refreshKey={refresh} onStarted={(s) => play(s.id)} />
        ) : view === "weak" ? (
          <WeakAreas store={store} refreshKey={refresh} onStarted={(s) => play(s.id)} />
        ) : (
          <ExamPlanner
            api={store}
            pickNodes={pickNodes}
            refreshKey={refresh}
            onPractice={setUp}
            onContinue={play}
          />
        )}
      </div>
    </SectionBarScope>
  );
}
