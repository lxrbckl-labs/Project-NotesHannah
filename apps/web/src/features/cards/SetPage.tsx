import {
  ArrowLeft,
  Check,
  ClipboardPaste,
  GripVertical,
  Play,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { Button, IconButton } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { ConfirmDialog } from "../../components/ui/dialog";
import { Notice } from "../../components/ui/notice";
import { Spinner } from "../../components/ui/states";
import { cn } from "../../lib/cn";
import { PasteCards } from "./PasteCards";
import type { CardSet, CardSetsApi, NewCard, SetCard } from "./types";

const SIDE =
  "w-full min-w-0 resize-none rounded-control border border-transparent bg-surface-muted px-3 py-2 text-body text-text placeholder:text-text-muted/80 hover:border-border focus-visible:border-border-strong focus-visible:bg-surface xl:text-ui";

/** A textarea as tall as what is in it. */
function Side({
  value,
  onChange,
  onCommit,
  onEnter,
  label,
  placeholder,
  testId,
  field,
}: {
  value: string;
  onChange: (value: string) => void;
  /** She left the field: save what changed. */
  onCommit: () => void;
  /** Enter moves on (Shift+Enter makes a new line). */
  onEnter: () => void;
  label: string;
  placeholder: string;
  testId: string;
  /** Its name on the page, so Enter can send the cursor to it. */
  field?: string;
}) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the text
  useEffect(() => {
    const el = own.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={own}
      data-field={field}
      rows={1}
      aria-label={label}
      placeholder={placeholder}
      maxLength={2000}
      value={value}
      data-testid={testId}
      className={SIDE}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onCommit}
      onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          onEnter();
        }
      }}
    />
  );
}

/**
 * One set: its cards as rows of term and definition, typed in place. Enter moves to the next
 * field and, from the last one, starts a new card. A card saves when she leaves it.
 */
export function SetPage({
  api,
  setId,
  onBack,
  onStudy,
  onGenerate,
  onDeleted,
}: {
  api: CardSetsApi;
  setId: string;
  onBack: () => void;
  onStudy: (set: CardSet, starredOnly: boolean) => void;
  /** Ask an agent to write cards for this set (the shell opens its request composer). */
  onGenerate?: ((set: CardSet) => void) | undefined;
  onDeleted: () => void;
}) {
  const [set, setSet] = useState<CardSet | null>(null);
  const [cards, setCards] = useState<SetCard[]>([]);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<NewCard>({ front: "", back: "" });
  const [error, setError] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  // What the server has, to tell a real edit from a field merely visited.
  const saved = useRef(new Map<string, NewCard>());
  const root = useRef<HTMLDivElement | null>(null);
  // At once when the field is there (so fast typing lands in it); a row still being drawn is
  // tried again once the page has caught up.
  const focus = (key: string) => {
    const find = () =>
      root.current?.querySelector<HTMLTextAreaElement>(`[data-field="${key}"]`) ?? null;
    const el = find();
    if (el) el.focus();
    else setTimeout(() => find()?.focus(), 40);
  };

  const load = useCallback(async () => {
    try {
      const data = await api.getSet(setId);
      setSet(data.set);
      setName(data.set.name);
      setCards(data.cards);
      saved.current = new Map(data.cards.map((c) => [c.id, { front: c.front, back: c.back }]));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load this set.");
    }
  }, [api, setId]);
  useEffect(() => void load(), [load]);

  const fail = (e: unknown, fallback: string) =>
    setError(e instanceof Error ? e.message : fallback);
  const patch = (id: string, change: Partial<SetCard>) =>
    setCards((list) => list.map((c) => (c.id === id ? { ...c, ...change } : c)));

  const commit = async (card: SetCard) => {
    const before = saved.current.get(card.id);
    const front = card.front.trim();
    const back = card.back.trim();
    if (!before || (before.front === front && before.back === back)) return;
    // A card cannot be half empty: put back what was there.
    if (!front || !back) return patch(card.id, before);
    try {
      const next = await api.updateCard(setId, card.id, { front, back });
      saved.current.set(card.id, { front: next.front, back: next.back });
    } catch (e) {
      fail(e, "Could not save the card.");
    }
  };

  const adding = useRef(false);
  const addFresh = async (then?: () => void) => {
    const front = fresh.front.trim();
    const back = fresh.back.trim();
    if (!front || !back || adding.current) return;
    adding.current = true;
    try {
      const [made] = await api.addCards(setId, [{ front, back }]);
      if (made) {
        saved.current.set(made.id, { front: made.front, back: made.back });
        setCards((list) => [...list, made]);
      }
      setFresh({ front: "", back: "" });
      then?.();
    } catch (e) {
      fail(e, "Could not add the card.");
    } finally {
      adding.current = false;
    }
  };

  const star = async (card: SetCard) => {
    patch(card.id, { starred: !card.starred });
    try {
      await api.updateCard(setId, card.id, { starred: !card.starred });
    } catch (e) {
      patch(card.id, { starred: card.starred });
      fail(e, "Could not star the card.");
    }
  };
  const remove = async (card: SetCard) => {
    setCards((list) => list.filter((c) => c.id !== card.id));
    try {
      await api.deleteCard(setId, card.id);
    } catch (e) {
      fail(e, "Could not remove the card.");
      void load();
    }
  };
  const accept = async (ids?: string[]) => {
    setCards((list) => list.map((c) => (!ids || ids.includes(c.id) ? { ...c, draft: false } : c)));
    try {
      await api.acceptDrafts(setId, ids);
    } catch (e) {
      fail(e, "Could not keep the drafts.");
      void load();
    }
  };
  const rename = async () => {
    const next = name.trim();
    if (!set || !next || next === set.name) return setName(set?.name ?? "");
    try {
      setSet(await api.renameSet(setId, next));
    } catch (e) {
      fail(e, "Could not rename the set.");
    }
  };
  // Dragging a row by its grip moves it as it passes over others; letting go saves the order.
  const dragOver = (overId: string) => {
    if (!dragging || dragging === overId) return;
    setCards((list) => {
      const from = list.findIndex((c) => c.id === dragging);
      const to = list.findIndex((c) => c.id === overId);
      if (from < 0 || to < 0) return list;
      const next = [...list];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  };
  const drop = async () => {
    setDragging(null);
    try {
      await api.reorderCards(
        setId,
        cards.filter((c) => !c.draft).map((c) => c.id),
      );
    } catch (e) {
      fail(e, "Could not save the order.");
    }
  };

  if (!set)
    return error ? <Notice tone="danger">{error}</Notice> : <Spinner label="Loading the set" />;

  const drafts = cards.filter((c) => c.draft);
  const kept = cards.filter((c) => !c.draft);
  const starred = kept.filter((c) => c.starred).length;

  return (
    <div className="space-y-6" data-testid="set-page" ref={root}>
      {/* One row at the top: back on the left, study on the right. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} data-testid="set-back">
          <ArrowLeft size={16} aria-hidden /> Cards
        </Button>
        <div className="flex items-center gap-2">
          {starred > 0 && (
            <Button size="sm" onClick={() => onStudy(set, true)} data-testid="study-starred">
              <Star size={15} aria-hidden className="fill-current" /> Study starred ({starred})
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={kept.length === 0}
            onClick={() => onStudy(set, false)}
            data-testid="study-set"
          >
            <Play size={15} aria-hidden /> Study ({kept.length})
          </Button>
        </div>
      </div>

      <header className="space-y-1">
        <p className="text-ui text-text-muted">
          {[set.course, set.term].filter(Boolean).join(" · ") || "No course"}
        </p>
        <input
          aria-label="Set name"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => void rename()}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          data-testid="set-title"
          className="-mx-2 w-full rounded-control border border-transparent bg-transparent px-2 py-1 text-display font-semibold text-text hover:border-border focus-visible:border-border-strong"
        />
      </header>

      {error && <Notice tone="danger">{error}</Notice>}

      {/* The ways cards get in, other than typing them below. */}
      <div
        role="toolbar"
        aria-label="Add cards"
        className="flex flex-wrap items-center gap-1 rounded-card border border-border bg-surface-muted p-1"
      >
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setPasting(true)}
          data-testid="paste-cards"
        >
          <ClipboardPaste size={15} aria-hidden /> Paste a list
        </Button>
        {onGenerate && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onGenerate(set)}
            data-testid="generate-cards"
          >
            <Sparkles size={15} aria-hidden /> Generate
          </Button>
        )}
        <IconButton
          size="sm"
          label="Delete this set"
          className="ml-auto"
          onClick={() => setDeleting(true)}
          data-testid="delete-set"
        >
          <Trash2 size={16} />
        </IconButton>
      </div>

      {drafts.length > 0 && (
        <Card padding="lg" as="section" aria-label="Drafts" data-testid="drafts">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-title font-semibold">
                {drafts.length} {drafts.length === 1 ? "draft" : "drafts"} from an agent
              </h2>
              <p className="text-ui text-text-muted">
                Keep the ones you want. Edit a draft before keeping it, or discard it.
              </p>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => void accept()}
              data-testid="accept-all"
            >
              <Check size={15} aria-hidden /> Keep all
            </Button>
          </div>
          <ul className="space-y-2">
            {drafts.map((c) => (
              <li key={c.id} className="flex items-start gap-2" data-testid="draft-row">
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <Side
                    value={c.front}
                    onChange={(front) => patch(c.id, { front })}
                    onCommit={() => void commit(c)}
                    onEnter={() => focus(`${c.id}:back`)}
                    label="Term"
                    placeholder="Term"
                    testId="card-front"
                  />
                  <Side
                    value={c.back}
                    onChange={(back) => patch(c.id, { back })}
                    onCommit={() => void commit(c)}
                    onEnter={() => undefined}
                    label="Definition"
                    placeholder="Definition"
                    testId="card-back"
                    field={`${c.id}:back`}
                  />
                </div>
                <IconButton
                  size="sm"
                  label="Keep this card"
                  onClick={() => void accept([c.id])}
                  data-testid="accept-draft"
                >
                  <Check size={16} />
                </IconButton>
                <IconButton
                  size="sm"
                  label="Discard this draft"
                  onClick={() => void remove(c)}
                  data-testid="discard-draft"
                >
                  <X size={16} />
                </IconButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card padding="lg" as="section" aria-label="Cards">
        <div className="mb-2 hidden gap-2 pl-8 pr-[5.25rem] text-label font-semibold uppercase tracking-wide text-text-muted sm:grid sm:grid-cols-2">
          <span>Term</span>
          <span>Definition</span>
        </div>
        <ol className="space-y-2" data-testid="card-rows">
          {kept.map((c, i) => (
            <li
              key={c.id}
              data-testid="card-row"
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                dragOver(c.id);
              }}
              className={cn("flex items-start gap-1", dragging === c.id && "opacity-50")}
            >
              <span
                draggable
                onDragStart={() => setDragging(c.id)}
                onDragEnd={() => void drop()}
                data-tip="Drag to reorder"
                aria-hidden
                className="mt-2 flex h-7 w-7 shrink-0 cursor-grab items-center justify-center text-text-muted/70 hover:text-text"
              >
                <GripVertical size={16} />
              </span>
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                <Side
                  value={c.front}
                  onChange={(front) => patch(c.id, { front })}
                  onCommit={() => void commit(c)}
                  onEnter={() => focus(`${c.id}:back`)}
                  label={`Term ${i + 1}`}
                  placeholder="Term"
                  testId="card-front"
                  field={`${c.id}:front`}
                />
                <Side
                  value={c.back}
                  onChange={(back) => patch(c.id, { back })}
                  onCommit={() => void commit(c)}
                  onEnter={() => focus(kept[i + 1] ? `${kept[i + 1]?.id}:front` : "new:front")}
                  label={`Definition ${i + 1}`}
                  placeholder="Definition"
                  testId="card-back"
                  field={`${c.id}:back`}
                />
              </div>
              <IconButton
                size="sm"
                label={c.starred ? "Remove the star" : "Star this card"}
                pressed={c.starred}
                onClick={() => void star(c)}
                data-testid="star-card"
              >
                <Star size={16} className={c.starred ? "fill-current" : undefined} />
              </IconButton>
              <IconButton
                size="sm"
                label="Remove this card"
                onClick={() => void remove(c)}
                data-testid="remove-card"
              >
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
          {/* Always one empty row at the end: filling it makes the next card. */}
          <li className="flex items-start gap-1" data-testid="new-card-row">
            <span className="mt-2 h-7 w-7 shrink-0" aria-hidden />
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
              <Side
                value={fresh.front}
                onChange={(front) => setFresh((f) => ({ ...f, front }))}
                onCommit={() => undefined}
                onEnter={() => focus("new:back")}
                label="New term"
                placeholder={kept.length === 0 ? "Term, e.g. Propranolol" : "Term"}
                testId="new-front"
                field={"new:front"}
              />
              <Side
                value={fresh.back}
                onChange={(back) => setFresh((f) => ({ ...f, back }))}
                onCommit={() => void addFresh()}
                onEnter={() => void addFresh(() => focus("new:front"))}
                label="New definition"
                placeholder={
                  kept.length === 0 ? "Definition, e.g. Non-selective beta blocker" : "Definition"
                }
                testId="new-back"
                field={"new:back"}
              />
            </div>
            <span className="w-[4.5rem] shrink-0 xl:w-[4rem]" aria-hidden />
          </li>
        </ol>
        <p className="mt-3 pl-8 text-ui text-text-muted">
          Enter moves to the next field and starts a new card. Shift+Enter makes a new line.
        </p>
      </Card>

      {pasting && (
        <PasteCards
          onClose={() => setPasting(false)}
          onAdd={async (list) => {
            const made = await api.addCards(setId, list);
            for (const c of made) saved.current.set(c.id, { front: c.front, back: c.back });
            setCards((all) => [...all, ...made]);
          }}
        />
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${set.name}?`}
        description={`The set is removed and its ${kept.length + drafts.length} cards go to the trash.`}
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          setDeleting(false);
          api.deleteSet(setId).then(onDeleted, (e) => fail(e, "Could not delete the set."));
        }}
      />
    </div>
  );
}
