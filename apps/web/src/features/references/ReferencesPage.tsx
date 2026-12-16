import type { ReferenceKind, SavedReference } from "@notes/schema";
import { BookMarked, ExternalLink as ExternalIcon, Globe, Lock, Plus, SearchX } from "lucide-react";
import { type FormEvent, useCallback, useMemo, useState } from "react";
import { HeaderArt } from "../../components/art/pills";
import { Page } from "../../components/Page";
import { Button, buttonClass } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { PageHeader } from "../../components/ui/page-header";
import { SectionTools } from "../../components/ui/section-bar";
import { EmptyState, ErrorState, LoadingList } from "../../components/ui/states";
import { Subheader } from "../../components/ui/subheader";
import { useHotkey } from "../hotkeys";
import { OutsideSearch } from "../search/rows";
import { SearchField } from "../search/SearchField";
import { useResultKeys } from "../search/useResultKeys";
import { ExternalLink } from "./ExternalLink";
import { filterReferences } from "./filter";
import { CourseFilters, KindFilters, usePublishReferencesPanel } from "./panel";
import { useReferences } from "./queries";
import { type FormSubject, ReferenceForm } from "./ReferenceForm";
import { ReferenceItem } from "./ReferenceItem";
import { BUILT_IN_RESOURCES, type BuiltInResource } from "./registry";

export function ReferencesPage() {
  const [form, setForm] = useState<FormSubject | null>(null);
  const openNew = useCallback(() => setForm({ mode: "new" }), []);
  useHotkey("references.new", openNew);

  // Her list and its filters live here, so the bar, the sidebar and the list all see the same state.
  const query = useReferences();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<ReferenceKind | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const keys = useResultKeys();
  const hasSaved = (query.data?.length ?? 0) > 0;
  const filtered = !!text.trim() || !!kind || !!course;
  const clear = useCallback(() => {
    setText("");
    setKind(null);
    setCourse(null);
  }, []);

  const courses = useMemo(() => {
    const found = new Map<string, string>();
    for (const r of query.data ?? []) {
      for (const p of r.places) {
        if (p.courseId && p.courseName && !p.trashed) found.set(p.courseId, p.courseName);
      }
    }
    return [...found].sort((a, b) => a[1].localeCompare(b[1]));
  }, [query.data]);

  // On a computer the sidebar holds the add button and the chips; the page keeps them only where
  // there is none (a phone, a tablet, or the page on its own).
  const inPanel = usePublishReferencesPanel({
    kind,
    setKind,
    course,
    setCourse,
    courses,
    hasSaved,
    filtered,
    onClear: clear,
    onNew: openNew,
  });

  return (
    <>
      {/* The page's one bar, full width and outside the padded column. It has just the text filter,
          so it only shows once there is a list to filter. */}
      {hasSaved ? (
        <Subheader data-testid="references-subheader">
          <SectionTools
            search={{
              value: text,
              onChange: setText,
              label: "Filter your references",
              placeholder: "Filter by title, note or address",
              testId: "reference-search",
              inputRef: keys.field,
              onKeyDown: (e) => {
                // With no words typed, Enter has nothing to open; Down still goes into the list.
                if (e.key === "Enter" && !text.trim()) return;
                keys.onFieldKeyDown(e);
              },
            }}
          />
        </Subheader>
      ) : null}
      <Page>
        {/* On a computer the sidebar entry names the page and the right sidebar holds the button, so there
            is no title block (Alex, 2026-12-15). A phone or tablet keeps it: it carries the button there. */}
        {inPanel ? (
          <h1 className="sr-only">References</h1>
        ) : (
          <PageHeader
            art={<HeaderArt kind="references" />}
            title="References"
            icon={<BookMarked />}
            description="Outside guidelines and tools you rely on, and the pages you saved from them."
            actions={
              inPanel ? undefined : (
                <Button
                  variant="primary"
                  data-testid="new-reference"
                  hotkey="references.new"
                  onClick={openNew}
                >
                  <Plus size={16} aria-hidden />
                  Add Reference
                </Button>
              )
            }
          />
        )}
        <div className="grid gap-8">
          {BUILT_IN_RESOURCES.map((resource) => (
            <ResourceCard key={resource.id} resource={resource} />
          ))}
          <SavedReferences
            query={query}
            text={text}
            kind={kind}
            setKind={setKind}
            course={course}
            setCourse={setCourse}
            courses={courses}
            inPanel={inPanel}
            filtered={filtered}
            onClear={clear}
            listRef={keys}
            onAdd={openNew}
            onEdit={(reference) => setForm({ mode: "edit", reference })}
          />
        </div>
        <ReferenceForm subject={form} onClose={() => setForm(null)} />
      </Page>
    </>
  );
}

/**
 * A built-in reference site: what it is, whether it needs her sign-in, a search box that opens its
 * search, its parts and topics (or a plain link to it when it has no parts).
 */
function ResourceCard({ resource: r }: { resource: BuiltInResource }) {
  const [words, setWords] = useState("");
  const id = `resource-${r.id}`;
  const search = r.searchUrl;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!search || !words.trim()) return;
    // A real new tab, as the parts' links open; noopener so the site cannot reach back.
    window.open(search(words), "_blank", "noopener,noreferrer");
  }

  return (
    <Card as="section" aria-labelledby={id} padding="lg" data-testid={`resource-${r.id}`}>
      <div className="mb-4 flex items-start gap-3">
        <span
          aria-hidden
          data-hue="teal"
          className="flex size-11 shrink-0 items-center justify-center rounded-card bg-tone-soft text-tone-text"
        >
          <Globe size={20} />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="text-title font-semibold">
            <ExternalLink href={r.home} className="hover:text-accent hover:underline">
              {r.name}
            </ExternalLink>
          </h2>
          <p className="mt-1 text-ui text-text-muted">{r.blurb}</p>
          {r.needsSignIn ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-ui" data-testid="needs-sign-in">
              <Lock size={14} aria-hidden className="shrink-0 text-text-muted" />
              Needs your school sign-in: until you sign in, its links open the {r.name} sign-in
              page.
            </p>
          ) : null}
        </div>
      </div>

      {search ? (
        <form onSubmit={submit} aria-label={`Search ${r.name}`} className="mb-5">
          <label htmlFor={`${id}-q`} className="sr-only">
            Search {r.name}
          </label>
          <div className="flex flex-wrap gap-2">
            <SearchField
              id={`${id}-q`}
              className="min-w-0 flex-1 basis-56"
              placeholder={r.searchHint ?? `Search ${r.name}`}
              value={words}
              onValueChange={setWords}
            />
            <Button type="submit" variant="primary" disabled={!words.trim()}>
              Search
              <span className="sr-only"> (opens in a new tab)</span>
            </Button>
          </div>
        </form>
      ) : null}

      {r.parts.length === 0 ? (
        <ExternalLink href={r.home} className={buttonClass({ size: "sm" })}>
          Open {r.name}
        </ExternalLink>
      ) : null}

      {r.parts.length > 0 ? (
        <ul
          className="grid items-start gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
          aria-label={`Parts of ${r.name}`}
        >
          {r.parts.map((part) => (
            <li key={part.href} className="min-w-0">
              <ExternalLink
                href={part.href}
                icon={false}
                // The same space between the border and the words on all four sides (Alex, 2026-12-15). So a
                // card is as tall as its own words, not stretched to its row: stretching left a short card
                // with more room below (or, centred, above and below) than at its sides. The vertical padding
                // is a touch less than the horizontal to make up for the room a line of text carries above
                // and below its letters.
                className="flex flex-col rounded-card border border-border bg-bg px-4 py-3 leading-snug transition-colors duration-(--duration-instant) hover:border-border-strong hover:bg-surface-muted"
              >
                <span className="flex items-center gap-1.5 font-medium">
                  {part.label}
                  <ExternalIcon size={12} aria-hidden className="shrink-0 text-text-muted" />
                </span>
                <span className="mt-0.5 text-ui text-text-muted">{part.blurb}</span>
              </ExternalLink>
            </li>
          ))}
        </ul>
      ) : null}

      {search && r.topics.length > 0 ? (
        <div className="mt-5">
          <h3 className="mb-2 text-label font-semibold uppercase tracking-wide text-text-muted">
            Search by area
          </h3>
          <ul className="flex flex-wrap gap-2" aria-label={`Search ${r.name} by area`}>
            {r.topics.map((topic) => (
              <li key={topic} className="max-w-full">
                <ExternalLink
                  href={search(topic)}
                  icon={false}
                  className="hit-area inline-flex min-h-7 max-w-full items-center rounded-pill border border-border bg-surface px-3 text-label font-medium hover:bg-surface-muted"
                >
                  <span className="truncate">{topic}</span>
                </ExternalLink>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="mt-5 text-caption text-text-muted">{r.notice}</p>
    </Card>
  );
}

/** Her own list: filtered by words, kind and course (state kept by the page); pinned first. */
function SavedReferences({
  query,
  text,
  kind,
  setKind,
  course,
  setCourse,
  courses,
  inPanel,
  filtered,
  onClear,
  listRef: keys,
  onAdd,
  onEdit,
}: {
  query: ReturnType<typeof useReferences>;
  text: string;
  kind: ReferenceKind | null;
  setKind: (kind: ReferenceKind | null) => void;
  course: string | null;
  setCourse: (course: string | null) => void;
  courses: ReadonlyArray<readonly [string, string]>;
  /** The sidebar holds the chips, so the page leaves them out. */
  inPanel: boolean;
  filtered: boolean;
  onClear: () => void;
  listRef: ReturnType<typeof useResultKeys>;
  onAdd: () => void;
  onEdit: (r: SavedReference) => void;
}) {
  const shown = useMemo(
    () =>
      filterReferences(
        (query.data ?? []).filter(
          (r) =>
            (!kind || r.kind === kind) &&
            (!course || r.places.some((p) => p.courseId === course && !p.trashed)),
        ),
        text,
      ),
    [query.data, text, kind, course],
  );

  return (
    <section aria-labelledby="saved-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="saved-title" className="text-title font-semibold">
          Your saved references
        </h2>
        {/* With the right sidebar the one add button lives there; these two are for a phone or tablet. */}
        {inPanel ? null : (
          <Button size="sm" onClick={onAdd}>
            <Plus size={16} aria-hidden />
            Add
          </Button>
        )}
      </div>
      {query.isPending ? (
        <LoadingList rows={2} label="Loading references" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState
          icon={<BookMarked size={26} />}
          title="No saved references yet"
          action={
            inPanel ? undefined : (
              <Button variant="primary" onClick={onAdd}>
                <Plus size={16} aria-hidden />
                Add Reference
              </Button>
            )
          }
        >
          Found a guideline page you keep going back to? Paste its address here, add a note, and tie
          it to the lectures it belongs with.
        </EmptyState>
      ) : (
        <>
          {inPanel ? null : (
            <div className="mb-4 grid gap-3">
              <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
                <legend className="sr-only">Kind</legend>
                <KindFilters kind={kind} setKind={setKind} />
              </fieldset>
              {courses.length > 0 ? (
                <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
                  <legend className="sr-only">Course</legend>
                  <CourseFilters course={course} setCourse={setCourse} courses={courses} />
                </fieldset>
              ) : null}
            </div>
          )}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the references */}
          <div ref={keys.list} onKeyDown={keys.onListKeyDown}>
            {shown.length === 0 ? (
              <>
                <EmptyState icon={<SearchX size={26} />} title="Nothing matches" compact>
                  {filtered && !inPanel ? (
                    <button
                      type="button"
                      className={buttonClass({ size: "sm", className: "mt-2" })}
                      onClick={onClear}
                    >
                      Clear the filters
                    </button>
                  ) : null}
                </EmptyState>
                {text.trim() ? <OutsideSearch q={text.trim()} /> : null}
              </>
            ) : (
              <ul className="grid gap-2.5" aria-label="Your saved references">
                {shown.map((r) => (
                  <ReferenceItem key={r.id} reference={r} onEdit={onEdit} q={text} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
