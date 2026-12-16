import { Bookmark, RotateCw } from "lucide-react";
import { useState } from "react";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { Notice } from "../../../components/ui/notice";
import { PageHeader } from "../../../components/ui/page-header";
import { BAR_BUTTON, SectionTools } from "../../../components/ui/section-bar";
import { SegmentedControl } from "../../../components/ui/segmented";
import { EmptyState, Spinner } from "../../../components/ui/states";
import { matchesWords } from "../../../lib/search";
import { formatDay, localDate } from "../lib/dates";
import { useAsync } from "../lib/hooks";
import type { NotebookItem, PracticeStore, SavedItem, SessionState } from "../types";
import { TYPE_LABELS } from "../types";
import { Markdown } from "../ui/Markdown";

type NotebookView = "missed" | "saved";

const VIEWS = [
  { value: "missed", label: "Missed" },
  { value: "saved", label: "Saved" },
] as const;

/** The notebook: the questions she missed, and the ones she saved to come back to. */
export function Notebook({
  store,
  onStarted,
  refreshKey = 0,
}: {
  store: PracticeStore;
  onStarted: (s: SessionState) => void;
  refreshKey?: number;
}) {
  const [view, setView] = useState<NotebookView>("missed");
  const switcher = (
    <SegmentedControl label="Which questions" value={view} onValueChange={setView} items={VIEWS} />
  );
  return (
    <div className="space-y-6" data-testid="notebook">
      {switcher}
      {view === "missed" ? (
        <Missed store={store} onStarted={onStarted} refreshKey={refreshKey} />
      ) : (
        <Saved store={store} onStarted={onStarted} refreshKey={refreshKey} />
      )}
    </div>
  );
}

function Missed({
  store,
  onStarted,
  refreshKey,
}: {
  store: PracticeStore;
  onStarted: (s: SessionState) => void;
  refreshKey: number;
}) {
  const { data, error, loading, reload } = useAsync(
    () => store.listNotebook(),
    [store, refreshKey],
  );
  const [query, setQuery] = useState("");
  if (loading && !data) return <Spinner label="Opening your notebook" />;
  if (error)
    return (
      <Notice
        tone="danger"
        action={
          <Button size="sm" onClick={reload}>
            Retry
          </Button>
        }
      >
        {error}
      </Notice>
    );
  const items = data ?? [];
  const shown = items.filter((i) =>
    matchesWords([i.promptText, i.origin, i.reason, TYPE_LABELS[i.entry.type], ...i.tags], query),
  );

  const retry = async (ids?: string[]) => {
    const formats = [...new Set(items.map((i) => i.entry.type))];
    const picked = ids ? items.filter((i) => ids.includes(i.entry.questionId)) : items;
    onStarted(
      await store.startSession({
        scope: { kind: "missed" },
        formats: [...new Set(picked.map((i) => i.entry.type))].length
          ? [...new Set(picked.map((i) => i.entry.type))]
          : formats,
        length: Math.min(100, Math.max(1, picked.length)),
        ...(ids ? { questionIds: ids, label: "Missed questions" } : {}),
      }),
    );
  };

  return (
    <div className="space-y-6" data-testid="notebook-missed">
      <PageHeader
        title="Missed questions"
        description="Questions you got wrong wait here. Answer one correctly and it leaves. Calculations need two correct answers in a row."
      />
      <SectionTools
        search={
          items.length > 0
            ? { value: query, onChange: setQuery, label: "Search missed questions" }
            : undefined
        }
        action={
          items.length > 0 ? (
            <Button
              variant="primary"
              size="sm"
              className={BAR_BUTTON}
              data-testid="retry-all"
              onClick={() => void retry()}
            >
              <RotateCw size={16} aria-hidden /> Retry all {items.length}
            </Button>
          ) : null
        }
      />
      {items.length === 0 ? (
        <EmptyState title="Your notebook is empty" headingLevel={3} compact>
          Nothing is waiting. When you miss a question it will appear here with the reason, so you
          can come back to it.
        </EmptyState>
      ) : shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-border-strong bg-surface/55 p-4 text-ui text-text-muted backdrop-blur-md">
          No missed question matches "{query.trim()}".
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Missed questions">
          {shown.map((item) => (
            <NotebookRow
              key={item.entry.questionId}
              item={item}
              onRetry={() => void retry([item.entry.questionId])}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function NotebookRow({ item, onRetry }: { item: NotebookItem; onRetry: () => void }) {
  const { entry } = item;
  return (
    <li>
      <Card padding="lg" className="space-y-3" data-testid="notebook-row">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{TYPE_LABELS[entry.type]}</Badge>
          {item.origin && <Badge tone="neutral">{item.origin}</Badge>}
          <span className="text-caption text-text-muted">
            Missed {entry.timesMissed} {entry.timesMissed === 1 ? "time" : "times"}, last{" "}
            {formatDay(localDate(new Date(entry.lastMissedAt)), { weekday: undefined })}
          </span>
        </div>
        <div className="line-clamp-4 text-body font-medium">
          <Markdown text={item.promptText} />
        </div>
        <dl className="grid gap-3 text-ui md:grid-cols-2">
          <div className="rounded-card bg-surface-muted p-3.5">
            <dt className="text-caption font-semibold text-text-muted">Why it is here</dt>
            <dd className="mt-1">{item.reason ?? "You answered it incorrectly."}</dd>
          </div>
          <div className="rounded-card bg-surface-muted p-3.5">
            <dt className="text-caption font-semibold text-text-muted">How it leaves</dt>
            <dd className="mt-1">{item.leaveRule}</dd>
          </div>
        </dl>
        <Button variant="secondary" size="sm" onClick={onRetry} data-testid="retry-one">
          Retry this one
        </Button>
      </Card>
    </li>
  );
}

function Saved({
  store,
  onStarted,
  refreshKey,
}: {
  store: PracticeStore;
  onStarted: (s: SessionState) => void;
  refreshKey: number;
}) {
  const { data, error, loading, reload } = useAsync(() => store.listSaved(), [store, refreshKey]);
  const [query, setQuery] = useState("");
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  if (loading && !data) return <Spinner label="Opening your saved questions" />;
  if (error)
    return (
      <Notice
        tone="danger"
        action={
          <Button size="sm" onClick={reload}>
            Retry
          </Button>
        }
      >
        {error}
      </Notice>
    );
  const items = (data ?? []).filter((i) => !removed.has(i.questionId));
  const shown = items.filter((i) =>
    matchesWords([i.promptText, i.origin, TYPE_LABELS[i.type], ...i.tags], query),
  );

  const practise = async (picked: SavedItem[]) => {
    setProblem(null);
    try {
      onStarted(
        await store.startSession({
          scope: { kind: "all" },
          formats: [...new Set(picked.map((i) => i.type))],
          length: Math.min(100, Math.max(1, picked.length)),
          questionIds: picked.map((i) => i.questionId),
          label: "Saved questions",
        }),
      );
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The session could not start. Try again.");
    }
  };

  const remove = async (questionId: string) => {
    setProblem(null);
    setRemoved((r) => new Set(r).add(questionId));
    try {
      await store.setSaved(questionId, false);
    } catch (e) {
      setRemoved((r) => {
        const next = new Set(r);
        next.delete(questionId);
        return next;
      });
      setProblem(e instanceof Error ? e.message : "It could not be removed. Try again.");
    }
  };

  return (
    <div className="space-y-6" data-testid="notebook-saved">
      <PageHeader
        title="Saved questions"
        description="Questions you saved while you practiced. They stay here until you remove them."
      />
      <SectionTools
        search={
          items.length > 0
            ? { value: query, onChange: setQuery, label: "Search saved questions" }
            : undefined
        }
        action={
          items.length > 0 ? (
            <Button
              variant="primary"
              size="sm"
              className={BAR_BUTTON}
              data-testid="practice-saved"
              onClick={() => void practise(items.slice(0, 100))}
            >
              <RotateCw size={16} aria-hidden /> Practice all {items.length}
            </Button>
          ) : null
        }
      />
      {problem && <Notice tone="danger">{problem}</Notice>}
      {items.length === 0 ? (
        <EmptyState title="Nothing saved yet" headingLevel={3} compact>
          While you practice, press Save above a question to keep it here. Come back to it any time.
        </EmptyState>
      ) : shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-border-strong bg-surface/55 p-4 text-ui text-text-muted backdrop-blur-md">
          No saved question matches "{query.trim()}".
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Saved questions">
          {shown.map((item) => (
            <SavedRow
              key={item.questionId}
              item={item}
              onPractise={() => void practise([item])}
              onRemove={() => void remove(item.questionId)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SavedRow({
  item,
  onPractise,
  onRemove,
}: {
  item: SavedItem;
  onPractise: () => void;
  onRemove: () => void;
}) {
  return (
    <li>
      <Card padding="lg" className="space-y-3" data-testid="saved-row">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{TYPE_LABELS[item.type]}</Badge>
          {item.origin && <Badge tone="neutral">{item.origin}</Badge>}
          <span className="text-caption text-text-muted">
            Saved {formatDay(localDate(new Date(item.savedAt)), { weekday: undefined })}
          </span>
        </div>
        <div className="line-clamp-4 text-body font-medium">
          <Markdown text={item.promptText} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={onPractise} data-testid="practice-one">
            Practice this one
          </Button>
          <Button variant="ghost" size="sm" onClick={onRemove} data-testid="unsave">
            <Bookmark size={15} aria-hidden /> Remove from saved
          </Button>
        </div>
      </Card>
    </li>
  );
}
