import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useBlocker, useNavigate, useSearchParams } from "react-router";
import { ConfirmDialog } from "../../components/ui/dialog";
import { usePickNodes } from "../library/pickNodes";
import { nodeKeys } from "../library/queries";
import {
  PracticeApp,
  type PracticeStore,
  type PracticeView,
  type SessionScope,
  type SourceCitation,
} from "../practice";
import { useAsk } from "./ask";
import { useStores } from "./services";

const VIEWS: PracticeView[] = ["start", "cards", "notebook", "weak", "exams"];

/** `/practice`, `/exams` and `/practice/session/:id`: the practice module on the real server. */
function PracticeScreen({ route }: { route: "practice" | "exams" | "session" }) {
  const stores = useStores();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const pickNodes = usePickNodes();
  const ask = useAsk();
  const client = useQueryClient();
  // A star given in Practice is the library's favorite: refresh the library's lists after it, so the
  // Favorites section and the star on the lecture show it at once, not after their cache runs out.
  const store = useMemo<PracticeStore>(
    () => ({
      ...stores.practice,
      setNodeFavourite: async (nodeId, favourite) => {
        await stores.practice.setNodeFavourite?.(nodeId, favourite);
        await client.invalidateQueries({ queryKey: nodeKeys.all });
      },
    }),
    [stores.practice, client],
  );
  const [active, setActive] = useState(false);
  const blocker = useBlocker(() => active);
  const sessionId = route === "session" ? location.pathname.split("/").pop() : undefined;

  const fromUrl = params.get("view") as PracticeView | null;
  const view: PracticeView =
    route === "exams" ? "exams" : fromUrl && VIEWS.includes(fromUrl) ? fromUrl : "start";

  // "Practice this": a link names what to practice and the session starts at once.
  const autoStart = useMemo<SessionScope | undefined>(() => {
    const node = params.get("node");
    const exam = params.get("exam");
    if (node) return { kind: "nodes", nodeIds: [node] };
    if (exam) return { kind: "exam", examId: exam };
    if (params.get("missed")) return { kind: "missed" };
    return undefined;
  }, [params]);

  const onViewChange = useCallback(
    (next: PracticeView) => {
      if (next === "exams") navigate("/exams");
      else if (route === "exams")
        navigate(next === "start" ? "/practice" : `/practice?view=${next}`);
      else setParams(next === "start" ? {} : { view: next }, { replace: true });
    },
    [navigate, route, setParams],
  );

  const openSource = useCallback(
    (c: SourceCitation) =>
      navigate(`/files/${c.fileId}?page=${c.pageId}&quote=${encodeURIComponent(c.quote)}`),
    [navigate],
  );

  return (
    <>
      <PracticeApp
        store={store}
        currentNodeId={params.get("node")}
        pickNodes={pickNodes}
        view={view}
        onViewChange={onViewChange}
        onActiveChange={setActive}
        onOpenSource={openSource}
        onAskQuestion={(questionId) =>
          ask({ target: { type: "question", questionId }, label: "this question" })
        }
        onGenerateCards={(set) =>
          ask({
            target:
              set.nodeId || set.courseId
                ? { type: "node", nodeId: (set.nodeId ?? set.courseId) as string }
                : { type: "library" },
            label: `the set "${set.name}"`,
            kind: "other",
            message: `Write flashcards for my set "${set.name}"${set.course ? ` (${set.course})` : ""} from the documents I chose below. One fact per card: a short term on the front, its answer on the back.\n\nAdd them to the set with POST /api/card-sets/${set.id}/cards, each with its sources, so they arrive as drafts for me to keep or discard.`,
          })
        }
        initialSessionId={sessionId}
        autoStart={autoStart}
        autoStartQuestionId={params.get("question") ?? undefined}
      />
      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => !open && blocker.reset?.()}
        title="Leave this practice session?"
        description="Your answers so far are kept, and you can pick the session up again from Practice."
        confirmLabel="Leave"
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}

export const PracticeRoute = () => <PracticeScreen route="practice" />;
export const ExamsRoute = () => <PracticeScreen route="exams" />;
export const SessionRoute = () => <PracticeScreen route="session" />;
export default PracticeScreen;
