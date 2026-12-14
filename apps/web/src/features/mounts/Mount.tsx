import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Page } from "../../components/Page";
import { EmptyState, Skeleton } from "../../components/ui/states";
import { useToast } from "../../components/ui/toast";
import { appHttp } from "../../lib/api";
import { AddToSet, type CardSet } from "../cards";
import { setFirstLoadCountsAsSeen } from "../requests/model/wording";
import { SourceViewer } from "../sources/SourceViewer";
import {
  CONTRACT,
  type FeatureKey,
  type LoadedFeature,
  loadFeature,
  type MountContext,
} from "./modules";
import { useModuleNavigation } from "./navigation";
import { useStores } from "./services";

const BLURB: Record<FeatureKey, string> = {
  documents: "Study guides and notes you can read and edit will open here.",
  practice: "Practice questions, flashcards and your notebook of missed questions will live here.",
  practiceSession: "A practice session will run here.",
  exams: "Your exams, their dates and what each one covers will be listed here.",
  requests: "Things you ask an agent to make for you will be listed here.",
  conceptsIndex: "Drugs and drug classes, gathered from all your courses, will be browsed here.",
  concepts: "Drugs and drug classes, gathered from all your courses, will open here.",
};

/** Mount point for a feature built as its own module. Shows "coming soon" until the module exists. */
export function Mount({ feature }: { feature: FeatureKey }) {
  const loaded = useQuery({
    queryKey: ["mount", feature],
    queryFn: () => loadFeature(feature),
    staleTime: Number.POSITIVE_INFINITY,
  });

  if (loaded.isPending) {
    return (
      <Page>
        <Skeleton className="h-10 w-56" />
      </Page>
    );
  }
  if (loaded.isError || !loaded.data?.ok) {
    const reason =
      loaded.data && !loaded.data.ok ? loaded.data.reason : "The module could not be loaded.";
    return (
      <Page>
        <h1 className="mb-5 text-3xl font-semibold">{CONTRACT[feature].title}</h1>
        <EmptyState icon={<Sparkles size={26} />} title="Coming soon">
          {BLURB[feature]}
          {loaded.data && !loaded.data.ok && !loaded.data.missing ? ` ${reason}` : ""}
        </EmptyState>
      </Page>
    );
  }

  return <Loaded feature={loaded.data.feature} concepts={feature === "concepts"} />;
}

/** Flashcards a concept page made, waiting in the "add to a set" dialog. */
interface PendingCards {
  name: string;
  cards: { front: string; back: string }[];
}

function Loaded({ feature, concepts }: { feature: LoadedFeature; concepts: boolean }) {
  const params = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { Root, createStore } = feature;
  const store = useMemo(() => createStore(appHttp), [createStore]);
  const moduleNavigation = useModuleNavigation();
  const cardSets = useStores().practice.cardSets;
  const toast = useToast();
  const [pending, setPending] = useState<PendingCards | null>(null);
  const context: MountContext = {
    params,
    search,
    openSource: ({ fileId, pageId, quote }) => {
      const q = new URLSearchParams();
      if (pageId) q.set("page", pageId);
      if (quote) q.set("quote", quote);
      navigate(`/files/${fileId}${q.size ? `?${q}` : ""}`);
    },
    openNode: (nodeId) => navigate(`/library/${nodeId}`),
    SourceViewer,
  };
  const offerCards = concepts && cardSets;
  return (
    <>
      <Root
        store={store}
        {...context}
        {...moduleNavigation}
        {...(offerCards ? { onMakeCards: setPending } : {})}
      />
      {cardSets && pending && (
        <AddToSet
          api={cardSets}
          cards={pending.cards}
          suggestedName={pending.name}
          onClose={() => setPending(null)}
          onAdded={(set: CardSet, count: number) => {
            setPending(null);
            toast.success(`Added ${count} ${count === 1 ? "card" : "cards"} to "${set.name}"`);
          }}
        />
      )}
    </>
  );
}

export const DocumentsMount = () => <Mount feature="documents" />;
export const PracticeMount = () => <Mount feature="practice" />;
export const PracticeSessionMount = () => <Mount feature="practiceSession" />;
export const ExamsMount = () => <Mount feature="exams" />;
// A device that has never opened Requests starts with its existing answers marked as seen.
setFirstLoadCountsAsSeen(true);

export const RequestsMount = () => <Mount feature="requests" />;
export const ConceptsMount = () => <Mount feature="concepts" />;
export const ConceptsIndexMount = () => <Mount feature="conceptsIndex" />;
