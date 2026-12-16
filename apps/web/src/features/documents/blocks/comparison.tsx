import {
  BLOCK_LIMITS,
  type BlockOf,
  type CitedText,
  type RichText,
  richTextToPlain,
} from "@notes/schema";
import { MoveHorizontal, Plus } from "lucide-react";
import type { RefObject } from "react";
import { cn } from "../../../lib/cn";
import { useActions } from "../context";
import { addColumnWidth, removeColumnWidth, removeRowHeight } from "../model/tableSize";
import { CitedEntry } from "./cited";
import { LabelField, RemoveButton, useBlockEdit } from "./common";
import { RichTextView } from "./RichText";
import { TABLE_BAR, TABLE_BAR_ITEM, TABLE_BAR_LINE, TABLE_UNDER_BAR } from "./tableBar";
import { useTableResize } from "./tableResize";

type Comparison = BlockOf<"comparison_table">;
const empty = (): CitedText => ({ text: [], citations: [], flags: [] });

/**
 * Comparison table (D5): drugs down the side, attributes across. On a phone
 * it scrolls sideways with the drug column pinned. In Edit mode its column and row edges drag to
 * resize, like a table's (Hannah, 2026-12-13: most of her tables are comparisons).
 */
export function ComparisonBlock({ block }: { block: Comparison }) {
  const { editing, tools, patch } = useBlockEdit(block);
  const { openConcept } = useActions();
  const { title, attributes, rows, columnWidths, rowHeights } = block.content;
  const tone = block.style?.color ?? "blue";
  // The drug column, then one column per attribute.
  const columns = attributes.length + 1;
  const resize = useTableResize({
    on: editing,
    columns,
    rows: rows.length,
    columnWidths,
    rowHeights,
    patch,
  });
  const { widths, heights, sized, fitColumns } = resize;

  const setCell = (r: number, c: number, text: RichText) =>
    patch(
      {
        rows: rows.map((row, i) =>
          i === r
            ? { ...row, cells: row.cells.map((cell, j) => (j === c ? { ...cell, text } : cell)) }
            : row,
        ),
      },
      "Edit comparison",
    );
  const setAttribute = (c: number, value: RichText) =>
    patch({ attributes: attributes.map((a, j) => (j === c ? value : a)) }, "Rename attribute");
  const setSubject = (r: number, subject: RichText) =>
    patch({ rows: rows.map((row, i) => (i === r ? { ...row, subject } : row)) }, "Rename row");
  const addRow = () =>
    patch(
      { rows: [...rows, { subject: `Drug ${rows.length + 1}`, cells: attributes.map(empty) }] },
      "Add row",
    );
  const removeRow = (r: number) =>
    patch(
      {
        rows: rows.filter((_, i) => i !== r),
        ...(rowHeights ? { rowHeights: removeRowHeight(rowHeights, r) } : {}),
      },
      "Remove row",
    );
  const addAttribute = () =>
    patch(
      {
        attributes: [...attributes, `Attribute ${attributes.length + 1}`],
        rows: rows.map((row) => ({ ...row, cells: [...row.cells, empty()] })),
        ...(columnWidths ? { columnWidths: addColumnWidth(columnWidths, columns) } : {}),
      },
      "Add attribute",
    );
  const removeAttribute = (c: number) =>
    patch(
      {
        attributes: attributes.filter((_, j) => j !== c),
        rows: rows.map((row) => ({ ...row, cells: row.cells.filter((_, j) => j !== c) })),
        // Column 0 is the drug column: attribute c is column c + 1.
        ...(columnWidths ? { columnWidths: removeColumnWidth(columnWidths, c + 1) } : {}),
      },
      "Remove attribute",
    );

  return (
    <figure className="m-0" data-hue={tone} data-testid="comparison-table">
      {(title || tools) && (
        <figcaption className="doc-compare-title mb-2 text-body font-semibold">
          <LabelField
            block={block}
            field="title"
            value={title}
            label="Comparison title"
            placeholder="Title (optional)"
            onCommit={(value) => patch({ title: value }, "Edit title")}
          />
        </figcaption>
      )}
      {/* The same bar as a table's (blocks/tableBar.ts), joined to the top edge while editing. */}
      {tools && (
        <div role="toolbar" aria-label="Comparison" data-testid="table-bar" className={TABLE_BAR}>
          {rows.length < BLOCK_LIMITS.comparisonRows && (
            <button
              type="button"
              data-testid="add-comparison-row"
              onClick={addRow}
              className={TABLE_BAR_ITEM}
            >
              <Plus aria-hidden className="size-4" /> Row
            </button>
          )}
          {attributes.length < BLOCK_LIMITS.comparisonColumns && (
            <button
              type="button"
              data-testid="add-attribute"
              onClick={addAttribute}
              className={TABLE_BAR_ITEM}
            >
              <Plus aria-hidden className="size-4" /> Column
            </button>
          )}
          {columnWidths && (
            <>
              <span aria-hidden className={TABLE_BAR_LINE} />
              <button
                type="button"
                data-testid="fit-columns"
                onClick={fitColumns}
                className={TABLE_BAR_ITEM}
              >
                <MoveHorizontal aria-hidden className="size-4" /> Fit columns to text
              </button>
            </>
          )}
        </div>
      )}
      <div
        ref={resize.scroller as RefObject<HTMLDivElement | null>}
        className={cn(
          "doc-scroll-x relative rounded-card border border-border-strong bg-surface",
          tools && TABLE_UNDER_BAR,
        )}
        data-testid="comparison-scroll"
      >
        <table
          ref={resize.table}
          data-sized={sized ? "true" : undefined}
          style={
            sized && widths
              ? { tableLayout: "fixed", width: widths.reduce((sum, w) => sum + w, 0) }
              : undefined
          }
          className={cn(
            "doc-compare border-separate border-spacing-0 text-ui leading-snug",
            !sized && "w-full min-w-max",
          )}
        >
          {widths && (
            <colgroup>
              {widths.map((w, c) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional
                <col key={c} style={{ width: w }} />
              ))}
            </colgroup>
          )}
          <thead>
            <tr>
              <th
                scope="col"
                className={cn(
                  "doc-sticky-col doc-compare-head border-b border-tone-border bg-tone-soft px-3.5 py-2.5 text-left text-caption font-semibold uppercase tracking-wide text-tone-text",
                  !sized && "min-w-32",
                )}
              >
                <span className="sr-only">Drug</span>
              </th>
              {attributes.map((attribute, c) => (
                <th
                  // biome-ignore lint/suspicious/noArrayIndexKey: attributes are positional
                  key={c}
                  scope="col"
                  className={cn(
                    "doc-compare-head border-b border-tone-border bg-tone-soft px-3.5 py-2.5 text-left text-caption font-semibold uppercase tracking-wide text-tone-text",
                    !sized && "min-w-36 max-w-64",
                  )}
                >
                  <div className="flex items-center gap-1">
                    <div className="min-w-0 flex-1">
                      <LabelField
                        block={block}
                        field={`attributes.${c}`}
                        value={attribute}
                        required
                        label={`Attribute ${c + 1}`}
                        placeholder="Attribute"
                        onCommit={(v) => v && setAttribute(c, v)}
                      />
                    </div>
                    {tools && attributes.length > 1 && (
                      <RemoveButton
                        label={`Remove ${richTextToPlain(attribute)}`}
                        onClick={() => removeAttribute(c)}
                      />
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
                key={r}
                className="group/row"
                data-testid="comparison-row"
                style={heights?.[r] ? { height: heights[r] ?? undefined } : undefined}
              >
                <th
                  scope="row"
                  className={cn(
                    // Striped like a table (blocks/table.tsx): every second row shaded, and lines
                    // between cells only while editing.
                    "doc-sticky-col doc-cell px-3.5 py-3 text-left align-top font-semibold",
                    r % 2 === 1 ? "bg-(--doc-table-stripe)" : "bg-surface",
                    editing && "border-r border-border/60 shadow-[1px_0_0_var(--color-border)]",
                    editing && r > 0 && "border-t border-t-border/60",
                  )}
                >
                  {editing ? (
                    <div className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <LabelField
                          block={block}
                          field={`rows.${r}.subject`}
                          value={row.subject}
                          required
                          label={`Row ${r + 1} name`}
                          placeholder="Name"
                          onCommit={(v) => v && setSubject(r, v)}
                        />
                      </div>
                      {tools && rows.length > 2 && (
                        <RemoveButton
                          label={`Remove ${richTextToPlain(row.subject)}`}
                          onClick={() => removeRow(r)}
                        />
                      )}
                    </div>
                  ) : row.concept ? (
                    <button
                      type="button"
                      className="doc-concept text-left"
                      onClick={() => openConcept(row.concept as string)}
                    >
                      <RichTextView value={row.subject} block={block} />
                    </button>
                  ) : (
                    <RichTextView value={row.subject} block={block} />
                  )}
                </th>
                {row.cells.map((cell, c) => (
                  <td
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional
                    key={c}
                    className={cn(
                      "doc-cell px-3.5 py-3 align-top",
                      r % 2 === 1 && "bg-(--doc-table-stripe)",
                      editing && "border-l border-border/60",
                      !sized && "max-w-64",
                      editing && r > 0 && "border-t border-t-border/60",
                    )}
                  >
                    <CitedEntry
                      block={block}
                      field={`rows.${r}.cells.${c}`}
                      value={cell}
                      editing={editing}
                      label={`${richTextToPlain(row.subject)}, ${richTextToPlain(attributes[c] ?? [])}`}
                      onCommit={(text) => setCell(r, c, text)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {resize.handles}
      </div>
    </figure>
  );
}
