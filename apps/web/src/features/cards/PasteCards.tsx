import { useMemo, useState } from "react";
import { Button } from "../../components/ui/button";
import { Modal } from "../../components/ui/dialog";
import { inputClass } from "../../components/ui/field";
import { Notice } from "../../components/ui/notice";
import { cn } from "../../lib/cn";
import { parseCards } from "./parse";
import type { NewCard } from "./types";

/**
 * Paste a list and get cards: one per line, the term and its definition separated by a tab, a
 * dash, a colon, a semicolon or an equals sign. What will be added is shown before it is.
 */
export function PasteCards({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (cards: NewCard[]) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = useMemo(() => parseCards(text), [text]);
  const add = async () => {
    setBusy(true);
    try {
      await onAdd(parsed.cards.slice(0, 200));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the cards.");
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      wide
      onOpenChange={(o) => !o && onClose()}
      title="Paste a list"
      description="One card per line. Put a tab, a dash, a colon or an equals sign between the term and its definition. A set exported from Quizlet, or two columns copied from a spreadsheet, works as it is."
      footer={
        <>
          <Button data-cancel onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || parsed.cards.length === 0}
            onClick={() => void add()}
            data-testid="paste-add"
          >
            Add ({Math.min(parsed.cards.length, 200)})
          </Button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <textarea
          aria-label="Your list"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={"Propranolol - Non-selective beta blocker\nMetoprolol - Beta-1 selective"}
          data-testid="paste-text"
          className={cn(inputClass, "min-h-64 resize-y py-2.5 font-mono text-ui")}
        />
        <div className="min-h-64 min-w-0 space-y-2">
          {parsed.cards.length === 0 ? (
            <p className="text-ui text-text-muted">The cards will show here as you paste.</p>
          ) : (
            <ol
              className="max-h-80 divide-y divide-border overflow-y-auto rounded-control border border-border"
              data-testid="paste-preview"
            >
              {parsed.cards.slice(0, 200).map((c, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a preview list, rebuilt on every keystroke
                <li key={i} className="grid grid-cols-2 gap-3 px-3 py-2 text-ui">
                  <span className="min-w-0 break-words font-medium">{c.front}</span>
                  <span className="min-w-0 break-words text-text-muted">{c.back}</span>
                </li>
              ))}
            </ol>
          )}
          {parsed.cards.length > 200 && (
            <Notice tone="warning">Only the first 200 are added at once.</Notice>
          )}
          {parsed.skipped.length > 0 && (
            <div data-testid="paste-skipped">
              <Notice tone="warning">
                {parsed.skipped.length === 1 ? "1 line has" : `${parsed.skipped.length} lines have`}{" "}
                no term and definition to split, and will be left out: "{parsed.skipped[0]}"
                {parsed.skipped.length > 1 ? " and others." : "."}
              </Notice>
            </div>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
      </div>
    </Modal>
  );
}
