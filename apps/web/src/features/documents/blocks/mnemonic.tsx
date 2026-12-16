import { BLOCK_LIMITS, type BlockOf, type RichText, richTextToPlain } from "@notes/schema";
import { Sparkle } from "lucide-react";
import { seriesHue } from "../../../lib/hues";
import { RichField } from "../editor/RichField";
import { AddButton, Eyebrow, LabelField, RemoveButton, useBlockEdit } from "./common";

/** A mnemonic (D6): the device large, then each letter with what it stands for. */
export function MnemonicBlock({ block }: { block: BlockOf<"mnemonic"> }) {
  const { editing, tools, patch } = useBlockEdit(block);
  const { device, topic, parts, note } = block.content;
  const base = block.style?.color;
  // Each letter gets its own lively hue, unless the block has a color of its own.
  const toneFor = (i: number) => base ?? seriesHue(i);
  const setPart = (i: number, value: { key?: RichText; meaning?: RichText }) =>
    patch({ parts: parts.map((p, j) => (j === i ? { ...p, ...value } : p)) }, "Edit mnemonic");

  return (
    <section
      aria-label={`Mnemonic: ${richTextToPlain(device)}`}
      className="rounded-panel border border-border bg-surface p-4 shadow-raised md:p-5"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="mt-1 flex size-9 shrink-0 items-center justify-center rounded-control bg-hue-purple-soft text-hue-purple-text"
        >
          <Sparkle className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <Eyebrow>Mnemonic</Eyebrow>
          <div className="doc-mnemonic-device text-[1.5rem] leading-tight font-bold tracking-[0.04em]">
            <LabelField
              block={block}
              field="device"
              value={device}
              required
              label="Device"
              placeholder="Device"
              as="p"
              className="m-0"
              onCommit={(v) => v && patch({ device: v }, "Edit device")}
            />
          </div>
          {(topic || editing) && (
            <div className="text-ui text-text-muted">
              <LabelField
                block={block}
                field="topic"
                value={topic}
                label="What it helps remember"
                placeholder="What it helps remember"
                as="p"
                className="m-0"
                onCommit={(v) => patch({ topic: v }, "Edit topic")}
              />
            </div>
          )}
        </div>
      </div>
      <ol className="mt-4 grid list-none gap-2 p-0 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
        {parts.map((part, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional
            key={i}
            data-hue={toneFor(i)}
            className="flex items-start gap-3 rounded-card border border-tone-border bg-tone-soft p-3"
          >
            <span className="doc-mnemonic-key flex min-h-9 min-w-10 max-w-24 shrink-0 items-center justify-center rounded-control bg-tone-mark px-2 py-1 text-center text-[1.25rem] leading-tight font-bold text-tone-text">
              <span className={editing ? "block min-w-6" : undefined}>
                <LabelField
                  block={block}
                  field={`parts.${i}.key`}
                  value={part.key}
                  required
                  label={`Letter ${i + 1}`}
                  placeholder="?"
                  onCommit={(key) => key && setPart(i, { key })}
                />
              </span>
            </span>
            <div className="min-w-0 flex-1 pt-0.5 text-body leading-snug">
              <RichField
                blockId={block.id}
                field={`parts.${i}`}
                value={part.meaning}
                onCommit={(meaning) => setPart(i, { meaning })}
                block={block}
                flags={block.flags}
                label={`Meaning of ${richTextToPlain(part.key)}`}
                placeholder="What it stands for"
              />
            </div>
            {tools && parts.length > 1 && (
              <RemoveButton
                label={`Remove ${richTextToPlain(part.key)}`}
                onClick={() => patch({ parts: parts.filter((_, j) => j !== i) }, "Remove part")}
              />
            )}
          </li>
        ))}
      </ol>
      {tools && parts.length < BLOCK_LIMITS.mnemonicParts && (
        <div className="mt-2">
          <AddButton
            onClick={() => patch({ parts: [...parts, { key: "?", meaning: [] }] }, "Add part")}
          >
            Letter
          </AddButton>
        </div>
      )}
      {(note?.length || tools) && (
        <div className="mt-3 text-label text-text-muted">
          <RichField
            blockId={block.id}
            field="note"
            value={note ?? []}
            onCommit={(value) => patch({ note: value.length ? value : undefined }, "Edit note")}
            block={block}
            label="Mnemonic note"
            placeholder="Note (optional)"
          />
        </div>
      )}
    </section>
  );
}
