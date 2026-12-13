import type { BlockOf, RichText } from "@notes/schema";
import { BLOCK_LIMITS } from "@notes/schema";
import { cn } from "../../../lib/cn";
import { RichField } from "../editor/RichField";
import { addColumnWidth, removeColumnWidth, removeRowHeight } from "../model/tableSize";
import { useScrollEdges } from "../ui/hooks";
import { AddButton, PlainInput, RemoveButton, useBlockEdit } from "./common";
import { useTableResize } from "./tableResize";

/** The width of the column of row buttons shown while the table is being edited. */
const TOOLS_COLUMN_PX = 36;

export function TableBlock({ block }: { block: BlockOf<"table"> }) {
  const { editing, tools, patch, actions } = useBlockEdit(block);
  const { rows, headerRow, headerColumn, caption, columnWidths, rowHeights } = block.content;
  const columns = rows[0]?.length ?? 1;

  // The edges show whenever the document is in Edit mode, not only once the table is selected.
  const resize = useTableResize({
    on: editing,
    columns,
    rows: rows.length,
    columnWidths,
    rowHeights,
    patch,
    endInset: tools ? TOOLS_COLUMN_PX : 0,
  });
  const { widths, heights, sized, fitColumns } = resize;

  const setCell = (r: number, c: number, value: RichText) =>
    patch(
      {
        rows: rows.map((row, i) =>
          i === r ? row.map((cell, j) => (j === c ? value : cell)) : row,
        ),
      },
      "Edit cell",
    );
  const addRow = () =>
    patch({ rows: [...rows, Array.from({ length: columns }, () => [])] }, "Add row");
  const addColumn = () =>
    patch(
      {
        rows: rows.map((row) => [...row, []]),
        ...(columnWidths ? { columnWidths: addColumnWidth(columnWidths, columns) } : {}),
      },
      "Add column",
    );
  const removeRow = (r: number) =>
    patch(
      {
        rows: rows.filter((_, i) => i !== r),
        ...(rowHeights ? { rowHeights: removeRowHeight(rowHeights, r) } : {}),
      },
      "Remove row",
    );
  const removeColumn = (c: number) =>
    patch(
      {
        rows: rows.map((row) => row.filter((_, j) => j !== c)),
        ...(columnWidths ? { columnWidths: removeColumnWidth(columnWidths, c) } : {}),
      },
      "Remove column",
    );

  const edges = useScrollEdges(resize.scroller);

  const tableWidth = widths
    ? widths.reduce((sum, w) => sum + w, 0) + (tools ? TOOLS_COLUMN_PX : 0)
    : undefined;

  return (
    <figure className="m-0">
      {/*
       * A wide table scrolls sideways inside its own rounded box (with touch scrolling); the
       * box never pokes out of the block, whose rendering is clipped to it. Soft shadows at
       * the edges say there is more to the side.
       */}
      <div
        className="doc-table-wrap"
        data-more-start={edges.start ? "true" : undefined}
        data-more-end={edges.end ? "true" : undefined}
      >
        {/* A named region: a scrollable box must be reachable (and scrollable) by keyboard. */}
        <section
          ref={resize.scroller}
          tabIndex={edges.start || edges.end ? 0 : undefined}
          aria-label={caption ? `Table: ${caption}` : "Table"}
          data-testid="table-scroll"
          className="doc-scroll-x relative rounded-card border border-border bg-surface"
        >
          <table
            ref={resize.table}
            data-sized={sized ? "true" : undefined}
            style={sized ? { tableLayout: "fixed", width: tableWidth } : undefined}
            className={cn(
              "doc-table border-separate border-spacing-0 text-body leading-normal",
              !sized && "w-max min-w-full",
            )}
          >
            {widths && (
              <colgroup>
                {widths.map((w, c) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional
                  <col key={c} style={{ width: w }} />
                ))}
                {tools && <col style={{ width: TOOLS_COLUMN_PX }} />}
              </colgroup>
            )}
            {tools && (
              <thead>
                <tr>
                  {Array.from({ length: columns }, (_, c) => (
                    <th
                      // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional
                      key={c}
                      className="h-8 border-b border-border bg-surface-muted/50 p-0 text-right"
                    >
                      {columns > 1 && (
                        <RemoveButton
                          label={`Remove column ${c + 1}`}
                          onClick={() => removeColumn(c)}
                        />
                      )}
                    </th>
                  ))}
                  <th aria-hidden className="w-9 border-b border-border bg-surface-muted/50" />
                </tr>
              </thead>
            )}
            <tbody>
              {rows.map((row, r) => {
                const height = heights?.[r];
                return (
                  <tr
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
                    key={r}
                    data-testid="table-row"
                    style={height ? { height } : undefined}
                  >
                    {row.map((cell, c) => {
                      const header = (headerRow && r === 0) || (headerColumn && c === 0);
                      const Cell = header ? "th" : "td";
                      const field = `cell-${r}-${c}`;
                      return (
                        <Cell
                          // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional
                          key={c}
                          scope={header ? (r === 0 ? "col" : "row") : undefined}
                          data-testid="table-cell"
                          className={cn(
                            "doc-cell border-border px-3.5 py-2.5 text-left align-top",
                            !sized && "min-w-28",
                            r > 0 && "border-t",
                            c > 0 && "border-l",
                            header ? "bg-surface-muted font-semibold" : "bg-surface font-normal",
                            editing && "cursor-text",
                          )}
                          // A press anywhere in the cell (its padding, the space under short text)
                          // starts typing in that cell, instead of selecting page text that no
                          // editor holds and no tool can format.
                          onMouseDown={
                            editing
                              ? (event) => {
                                  const target = event.target as HTMLElement;
                                  if (
                                    event.button !== 0 ||
                                    target.closest(
                                      '[data-testid^="field-"], [contenteditable="true"], button, a, input',
                                    )
                                  )
                                    return;
                                  event.preventDefault();
                                  actions.requestFocus(block.id, "end", field);
                                }
                              : undefined
                          }
                        >
                          {/* Long text wraps at a readable width instead of stretching the column.
                            The View button's table density narrows it (documents.css). A column she
                            sized wraps at its own width. */}
                          <div className={cn("doc-cell-text", !sized && "max-w-80")}>
                            <RichField
                              blockId={block.id}
                              field={field}
                              value={cell}
                              onCommit={(value) => setCell(r, c, value)}
                              block={block}
                              flags={block.flags}
                              label={`Row ${r + 1}, column ${c + 1}`}
                              placeholder=" "
                            />
                          </div>
                        </Cell>
                      );
                    })}
                    {tools && (
                      <td
                        className={cn(
                          "w-9 border-l border-border bg-surface-muted/50 p-0 text-center align-middle",
                          r > 0 && "border-t",
                        )}
                      >
                        {rows.length > 1 && (
                          <RemoveButton
                            label={`Remove row ${r + 1}`}
                            onClick={() => removeRow(r)}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {resize.handles}
        </section>
      </div>
      {tools && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <AddButton onClick={addRow} testId="add-row">
            Row
          </AddButton>
          {columns < BLOCK_LIMITS.tableColumns && (
            <AddButton onClick={addColumn} testId="add-column">
              Column
            </AddButton>
          )}
          {columnWidths && (
            <button
              type="button"
              data-testid="fit-columns"
              onClick={fitColumns}
              className="inline-flex min-h-9 items-center rounded-control px-3 text-label font-medium text-text-muted hover:bg-surface-muted hover:text-text pointer-coarse:min-h-11"
            >
              Fit columns to text
            </button>
          )}
          <label className="ml-1 inline-flex min-h-9 items-center gap-2 text-label text-text-muted">
            <input
              type="checkbox"
              checked={headerRow}
              onChange={(e) => patch({ headerRow: e.target.checked }, "Header row")}
              className="size-4 accent-accent"
            />
            Header row
          </label>
          <label className="inline-flex min-h-9 items-center gap-2 text-label text-text-muted">
            <input
              type="checkbox"
              checked={headerColumn}
              onChange={(e) => patch({ headerColumn: e.target.checked }, "Header column")}
              className="size-4 accent-accent"
            />
            Header column
          </label>
        </div>
      )}
      {(caption || tools) && (
        <figcaption className="mt-2 text-center text-label text-text-muted">
          {tools ? (
            <PlainInput
              value={caption ?? ""}
              label="Table caption"
              placeholder="Caption (optional)"
              className="text-center"
              onCommit={(value) => patch({ caption: value || undefined }, "Edit caption")}
            />
          ) : (
            caption
          )}
        </figcaption>
      )}
    </figure>
  );
}
