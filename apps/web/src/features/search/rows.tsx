import { practice, type SearchHit } from "@notes/schema";
import { CircleHelp, FileText, Globe, MessageSquareText, TextQuote } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { ExternalLink } from "../references/ExternalLink";
import { outsideSearchLabel, SEARCHABLE_RESOURCES } from "../references/registry";
import { markWords, queryWords } from "./match";

/**
 * The rows every search shows, without the library or the router: the concepts module (mounted on
 * its own, with its own navigation) uses these as they are.
 */

/** A hit in her own words: a block of study material, a side note, a practice question, a transcript page. */
export type PassageHit = Extract<
  SearchHit,
  { kind: "block" | "margin_note" | "question" | "page" }
>;

/** The words of the query that match, marked in a line of text. */
export function Marked({ text, q }: { text: string; q: string }) {
  return (
    <>
      {markWords(text, queryWords(q)).map((part, i) =>
        part.hit ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one string, in order
          <mark key={i} data-hue="yellow" className="rounded-inline bg-tone-mark text-text">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

/** The look of one result row: a tinted icon tile, a title, a line of context. */
export const resultRowClass =
  "flex min-h-14 items-center gap-3 rounded-card border border-transparent px-2.5 py-2 hover:border-border hover:bg-surface-muted focus-visible:bg-surface-muted";

export function ResultRowContent({
  icon,
  title,
  snippet,
  q,
}: {
  icon: ReactNode;
  title: ReactNode;
  snippet?: string | null | undefined;
  q: string;
}) {
  return (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-tone-soft text-tone-text">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{title}</span>
        {snippet ? (
          <span className="block truncate text-ui text-text-muted">
            <Marked text={snippet} q={q} />
          </span>
        ) : null}
      </span>
    </>
  );
}

/** Where a passage opens: a page of a source file (with the match marked), a block or side note of a document, a question. */
export function passageHref(hit: PassageHit, q: string): string {
  if (hit.kind === "page") {
    return `/files/${hit.fileId}?page=${hit.pageId}&quote=${encodeURIComponent(q)}`;
  }
  if (hit.kind === "block") return `/doc/${hit.nodeId}?block=${hit.blockId}`;
  // A side note opens its document with the Notes panel on that note.
  if (hit.kind === "margin_note")
    return `/doc/${hit.nodeId}?block=${hit.blockId}&note=${hit.noteId}`;
  return `/question/${hit.questionId}`;
}

export function passageTitle(hit: PassageHit): string {
  if (hit.kind === "page") return `${hit.fileName}, page ${hit.pageIndex}`;
  if (hit.kind === "block") return hit.documentTitle;
  if (hit.kind === "margin_note") return `Side note · ${hit.documentTitle}`;
  return "Practice question";
}

export function passageSnippet(hit: PassageHit): string {
  return hit.kind === "question" ? practice.blanksAsGaps(hit.snippet) : hit.snippet;
}

export function PassageIcon({ hit }: { hit: PassageHit }) {
  if (hit.kind === "page") return <FileText size={18} aria-hidden />;
  if (hit.kind === "block") return <TextQuote size={18} aria-hidden />;
  if (hit.kind === "margin_note") return <MessageSquareText size={18} aria-hidden />;
  return <CircleHelp size={18} aria-hidden />;
}

export function passageKey(hit: PassageHit): string {
  if (hit.kind === "page") return hit.pageId;
  if (hit.kind === "block") return hit.blockId;
  if (hit.kind === "margin_note") return hit.noteId;
  return hit.questionId;
}

/**
 * The header search's row for a passage, for screens that navigate on their own instead of through
 * the router: a real link, so a new tab still works, that hands the address to `onOpen` on a plain click.
 */
export function PassageHitLink({
  hit,
  q,
  onOpen,
}: {
  hit: PassageHit;
  q: string;
  onOpen: (href: string) => void;
}) {
  const href = passageHref(hit, q);
  return (
    <a
      href={href}
      onClick={(event: MouseEvent) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        onOpen(href);
      }}
      data-hue="accent"
      data-result
      className={resultRowClass}
    >
      <ResultRowContent
        icon={<PassageIcon hit={hit} />}
        title={passageTitle(hit)}
        snippet={passageSnippet(hit)}
        q={q}
      />
    </a>
  );
}

/**
 * Below every result list, and in place of one when nothing matched: the same words on each
 * built-in site with a search (PharmGuides, Lexicomp), one compact row each, in a new tab.
 */
export function OutsideSearch({ q, onPick }: { q: string; onPick?: (() => void) | undefined }) {
  return (
    <ul
      aria-label="Search outside references"
      className="mt-3 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface"
    >
      {SEARCHABLE_RESOURCES.map((site) => (
        <li key={site.id}>
          <ExternalLink
            href={site.searchUrl(q)}
            onClick={onPick}
            data-testid={`search-${site.id}`}
            data-result
            className="flex min-h-11 items-center gap-2.5 px-3 py-2 text-ui hover:bg-surface-muted focus-visible:bg-surface-muted"
          >
            <Globe size={16} aria-hidden className="shrink-0 text-text-muted" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {outsideSearchLabel(site, q)}
            </span>
          </ExternalLink>
        </li>
      ))}
    </ul>
  );
}

/** A titled group of result rows, as the header search lists each kind. */
export function ResultGroup({
  title,
  testId,
  children,
}: {
  title: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} data-testid={testId}>
      <h3 className="mb-1.5 px-1 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted">
        {title}
      </h3>
      <ul className="grid gap-1.5" aria-label={title}>
        {children}
      </ul>
    </section>
  );
}
