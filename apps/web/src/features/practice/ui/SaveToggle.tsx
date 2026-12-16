import { Bookmark } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../../components/ui/button";
import type { PracticeStore } from "../types";
import { QUIET } from "./quiet";

/**
 * Save a question to come back to later (the Saved list in the notebook), or take it off the list.
 * It changes at once and goes back if the server refuses. Both words take the same room, so the
 * buttons beside it and the question below never move.
 */
export function SaveToggle({
  store,
  questionId,
  saved: savedAtStart,
  onError,
  onChange,
  className = "",
}: {
  store: PracticeStore;
  questionId: string;
  saved: boolean;
  onError?: ((message: string) => void) | undefined;
  onChange?: ((saved: boolean) => void) | undefined;
  className?: string;
}) {
  const [saved, setSaved] = useState(savedAtStart);
  const [busy, setBusy] = useState(false);
  // Another question, or fresh news from the server: start from what it says.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new question resets it even when both say the same
  useEffect(() => setSaved(savedAtStart), [savedAtStart, questionId]);

  async function toggle() {
    if (busy) return;
    const next = !saved;
    setSaved(next);
    setBusy(true);
    try {
      await store.setSaved(questionId, next);
      onChange?.(next);
    } catch (e) {
      setSaved(!next);
      onError?.(e instanceof Error ? e.message : "The question could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      className={`${QUIET} ${className}`}
      data-testid="save-question"
      aria-pressed={saved}
      data-tip={
        saved ? "Remove it from your saved questions" : "Keep this question to come back to later"
      }
      onClick={() => void toggle()}
    >
      <Bookmark size={15} aria-hidden fill={saved ? "currentColor" : "none"} />
      {/* Both words in one cell, the unused one hidden, so the button keeps one width. */}
      <span className="grid">
        <span aria-hidden className="invisible col-start-1 row-start-1">
          Saved
        </span>
        <span className="col-start-1 row-start-1">{saved ? "Saved" : "Save"}</span>
      </span>
    </Button>
  );
}
