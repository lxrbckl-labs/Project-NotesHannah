import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw, Shuffle, Star } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, IconButton } from "../../components/ui/button";
import { Notice } from "../../components/ui/notice";
import { ProgressBar } from "../../components/ui/progress";
import { Spinner } from "../../components/ui/states";
import { cn } from "../../lib/cn";
import { Markdown } from "../practice/ui/Markdown";
import type { CardSet, CardSetsApi, SetCard } from "./types";

/** One face of the card. Both sit in the same grid cell, so the card is as tall as the taller. */
const FACE =
  "col-start-1 row-start-1 flex flex-col items-center justify-center gap-3 rounded-card border border-border bg-surface p-8 text-center shadow-card [backface-visibility:hidden]";

/** A repeatable shuffle: the same seed gives the same order, so a re-render does not reshuffle. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let s = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * Flip through a set: the term, then its definition on a click or Space. Arrows move between
 * cards, shuffle mixes them, and a star marks the ones to come back to.
 */
export function Study({
  api,
  setId,
  starredOnly,
  onBack,
}: {
  api: CardSetsApi;
  setId: string;
  starredOnly: boolean;
  onBack: () => void;
}) {
  const [set, setSet] = useState<CardSet | null>(null);
  const [cards, setCards] = useState<SetCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [seed, setSeed] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let live = true;
    api.getSet(setId).then(
      (data) => {
        if (!live) return;
        setSet(data.set);
        setCards(data.cards.filter((c) => !c.draft && (!starredOnly || c.starred)));
      },
      (e) => live && setError(e instanceof Error ? e.message : "Could not load this set."),
    );
    return () => {
      live = false;
    };
  }, [api, setId, starredOnly]);

  const order = useMemo(() => (cards ? (seed ? shuffled(cards, seed) : cards) : []), [cards, seed]);
  const card = order[at];
  const go = useCallback(
    (step: number) => {
      setFlipped(false);
      if (step > 0 && at + step >= order.length) return setDone(true);
      setAt((i) => Math.max(0, Math.min(order.length - 1, i + step)));
    },
    [at, order.length],
  );
  const restart = () => {
    setAt(0);
    setFlipped(false);
    setDone(false);
  };
  const star = async () => {
    if (!card) return;
    const next = !card.starred;
    setCards((list) => (list ?? []).map((c) => (c.id === card.id ? { ...c, starred: next } : c)));
    try {
      await api.updateCard(setId, card.id, { starred: next });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not star the card.");
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return;
      if (event.key === " ") {
        event.preventDefault();
        setFlipped((f) => !f);
      } else if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const back = (
    <Button variant="ghost" size="sm" onClick={onBack} data-testid="study-back">
      <ArrowLeft size={16} aria-hidden /> {set?.name ?? "Set"}
    </Button>
  );
  if (error && !cards) return <Notice tone="danger">{error}</Notice>;
  if (!cards || !set) return <Spinner label="Loading the cards" />;
  if (order.length === 0)
    return (
      <div className="space-y-6">
        {back}
        <p className="text-ui text-text-muted">
          {starredOnly ? "No starred cards in this set." : "This set has no cards yet."}
        </p>
      </div>
    );

  return (
    <div className="space-y-5" data-testid="study">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {back}
        <div className="flex items-center gap-1">
          <IconButton
            size="sm"
            label={seed ? "Back to the set's order" : "Shuffle"}
            pressed={seed !== 0}
            onClick={() => {
              setSeed((s) => (s ? 0 : order.length * 7919 + at + 1));
              restart();
            }}
            data-testid="study-shuffle"
          >
            <Shuffle size={16} />
          </IconButton>
          {card && !done && (
            <IconButton
              size="sm"
              label={card.starred ? "Remove the star" : "Star this card"}
              pressed={card.starred}
              onClick={() => void star()}
              data-testid="study-star"
            >
              <Star size={16} className={card.starred ? "fill-current" : undefined} />
            </IconButton>
          )}
        </div>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      <ProgressBar
        size="sm"
        value={done ? order.length : at + 1}
        max={order.length}
        label={`Card ${Math.min(at + 1, order.length)} of ${order.length}`}
      />
      {done || !card ? (
        <div
          className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-card border border-border bg-surface p-8 text-center"
          data-testid="study-done"
        >
          <p className="text-title font-semibold">
            That is all {order.length} {order.length === 1 ? "card" : "cards"}.
          </p>
          <div className="flex gap-2">
            <Button onClick={restart} data-testid="study-again">
              <RotateCcw size={15} aria-hidden /> Again
            </Button>
            <Button variant="primary" onClick={onBack}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* The card turns over on its middle: two faces back to back, the far one hidden. Keyed by
              the card, so the next card arrives face up without turning. */}
          <button
            key={card.id}
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? "Show the term" : "Show the definition"}
            data-testid="study-card"
            data-side={flipped ? "back" : "front"}
            className="block w-full rounded-card [perspective:1400px]"
          >
            <span
              className={cn(
                "grid min-h-72 w-full transition-transform duration-500 ease-out [transform-style:preserve-3d] motion-reduce:transition-none",
                flipped && "[transform:rotateY(180deg)]",
              )}
            >
              {(["front", "back"] as const).map((side) => (
                <span
                  key={side}
                  aria-hidden={(side === "back") !== flipped}
                  data-face={side}
                  className={cn(FACE, side === "back" && "[transform:rotateY(180deg)]")}
                >
                  <span className="text-label font-semibold uppercase tracking-wide text-text-muted">
                    {side === "back" ? "Definition" : "Term"}
                  </span>
                  <Markdown
                    text={side === "back" ? card.back : card.front}
                    className={side === "back" ? "text-title" : "text-display font-semibold"}
                  />
                </span>
              ))}
            </span>
          </button>
          <div className="flex items-center justify-center gap-3">
            <IconButton
              label="Previous card"
              disabled={at === 0}
              onClick={() => go(-1)}
              data-testid="study-prev"
            >
              <ChevronLeft size={20} />
            </IconButton>
            <span
              className="min-w-20 text-center text-ui tabular-nums text-text-muted"
              data-testid="study-count"
            >
              {at + 1} / {order.length}
            </span>
            <IconButton label="Next card" onClick={() => go(1)} data-testid="study-next">
              <ChevronRight size={20} />
            </IconButton>
          </div>
          <p className="text-center text-ui text-text-muted">
            Space flips the card. The arrow keys move between cards.
          </p>
        </>
      )}
    </div>
  );
}
