import type {
  BrandGenericPair,
  Citation,
  ComparisonInput,
  ComparisonResult,
  Concept,
  ConceptFilter,
  ConceptPage,
  ConceptSearchResult,
  ConceptSummary,
  ConceptType,
  CreateRequestInput,
  FilterResult,
  GraphResult,
  RelationType,
  StudyRequest,
} from "@notes/schema";
import type { PassageHit } from "../search/rows";

export type {
  BrandGenericPair,
  Citation,
  ComparisonInput,
  ComparisonResult,
  Concept,
  ConceptFilter,
  ConceptPage,
  ConceptSearchResult,
  ConceptSummary,
  ConceptType,
  FilterResult,
  GraphResult,
  PassageHit,
  RelationType,
};

/** The kinds `searchNotes` asks the app's search for: hits in her own words ("Also in your notes"). */
export const PASSAGE_KINDS = ["block", "margin_note", "question", "page"] as const;

export interface ListQuery {
  type?: ConceptType;
  q?: string;
  cursor?: string;
  limit?: number;
}

export interface GraphOptions {
  hops: 1 | 2;
  maxNodes?: number;
  relationTypes?: RelationType[];
}

/** What the concept screens need from the server. Plain object: tests and the demo fake it. */
export interface ConceptsStore {
  list(query?: ListQuery): Promise<{ items: ConceptSummary[]; nextCursor: string | null }>;
  /** Name search, best match first; each result says which brand, generic or alias matched. */
  search(
    q: string,
    options?: { type?: ConceptType; limit?: number },
  ): Promise<ConceptSearchResult[]>;
  /**
   * The same words in her study material, side notes, practice questions and transcripts (the
   * app's search, those kinds only). Optional: without it the index shows terms only.
   */
  searchNotes?(q: string, options?: { limit?: number }): Promise<PassageHit[]>;
  page(id: string): Promise<ConceptPage>;
  graph(id: string, options: GraphOptions): Promise<GraphResult>;
  query(filter: ConceptFilter): Promise<FilterResult>;
  compare(input: ComparisonInput): Promise<ComparisonResult>;
  brandGeneric(options?: { classId?: string; limit?: number }): Promise<BrandGenericPair[]>;
  merge(keepId: string, mergeId: string): Promise<{ concept: Concept; mergedId: string }>;
  /** Leaves a request (the composer's `submit`). */
  createRequest(input: CreateRequestInput): Promise<StudyRequest>;
}

/** What the shell hands every module (mirrors `MountContext` in features/mounts/modules.ts). */
export interface ConceptsMountContext {
  params: Record<string, string | undefined>;
  search: URLSearchParams;
  openSource: (target: { fileId: string; pageId?: string; quote?: string }) => void;
  openNode: (nodeId: string) => void;
  /** Unused here: citations open through `openSource`. */
  SourceViewer?: unknown;
}

/**
 * Navigation the module needs beyond the mount context. All optional: the defaults push the
 * browser URL (`/concepts/:id`, `/concepts`, `/doc/:nodeId?block=`) and fire `popstate` so the
 * shell's router follows. The demo page overrides them.
 */
export interface ConceptsNavigation {
  onOpenConcept?: (conceptId: string) => void;
  onOpenIndex?: () => void;
  onOpenDocument?: (target: { nodeId: string; blockId?: string | null }) => void;
  onOpenQuestion?: (target: { questionId: string; nodeId: string | null }) => void;
  /** Open an app address (a search hit under "Also in your notes"). */
  onOpenPath?: (path: string) => void;
}

/** Flashcards made from a concept's page, on their way to the shell's "add to a set" dialog. */
export interface ConceptCardsInput {
  name: string;
  cards: { front: string; back: string }[];
}

/** Capabilities the shell may lend the concept page. Without them the buttons are not offered. */
export interface ConceptsExtras {
  onMakeCards?: (input: ConceptCardsInput) => void;
}

export type ConceptsViewProps = { store: ConceptsStore } & ConceptsMountContext &
  ConceptsNavigation &
  ConceptsExtras;
