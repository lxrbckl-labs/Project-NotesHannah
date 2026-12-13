import type { BlockOf, RichText } from "@notes/schema";
import { BLOCK_LIMITS } from "@notes/schema";
import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "../../../lib/cn";
import { RichField } from "../editor/RichField";
import {
  addColumnWidth,
  columnWidthsFor,
  removeColumnWidth,
  removeRowHeight,
  resizeColumn,
  resizeRow,
} from "../model/tableSize";
import { useScrollEdges } from "../ui/hooks";
import { AddButton, PlainInput, RemoveButton, useBlockEdit } from "./common";

/** The width of the column of row buttons shown while the table is being edited. */
const TOOLS_COLUMN_PX = 36;
/** How far an arrow key moves an edge. */
const KEY_STEP_PX = 16;

/** Where the column and row edges are, measured from the table, in the scroll box's coordinates. */
interface Geometry {
  top: number;
  left: number;
  width: number;
  height: number;
  /** Right edge of each column. */
  columns: number[];
  /** Bottom edge of each body row. */
  rows: number[];
}

/** A cell of each column in the first body row, without the column of row buttons. */
function firstRowCells(table: HTMLTableElement, columns: number): HTMLElement[] {
  const first = table.tBodies[0]?.rows[0];
  return first ? (Array.from(first.cells).slice(0, columns) as HTMLElement[]) : [];
}

function bodyRows(table: HTMLTableElement): HTMLTableRowElement[] {
  return Array.from(table.tBodies[0]?.rows ?? []);
}

export function TableBlock({ block }: { block: BlockOf<"table"> }) {
  const { editing, tools, patch, actions } = useBlockEdit(block);
  const { rows, headerRow, headerColumn, caption, columnWidths, rowHeights } = block.content;
  const columns = rows[0]?.length ?? 1;

  // While an edge is dragged the table follows the pointer; the block keeps what was saved.
  const [draft, setDraft] = useState<{
    widths?: number[];
    heights?: (number | null)[] | undefined;
  } | null>(null);
  // The saved sizes arrived (or the tools went away): the draft has done its job.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a change to the saved sizes ends the draft
  useEffect(() => setDraft(null), [columnWidths, rowHeights, tools]);
  const widths: number[] | null = draft?.widths ?? columnWidthsFor(columnWidths, columns);
  const heights = draft && "heights" in draft ? draft.heights : rowHeights;
  const sized = widths !== null;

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
  const fitColumns = () => patch({ columnWidths: undefined }, "Fit columns to text");

  const scroller = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const edges = useScrollEdges(scroller);

  // The edges to drag, measured while the table is being edited.
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const measure = useCallback(() => {
    const box = scroller.current;
    const table = tableRef.current;
    if (!box || !table) return;
    const origin = box.getBoundingClientRect();
    // From the viewport to the box's padding edge (inside its border), where the handles sit.
    const x = (v: number) => v - origin.left - box.clientLeft + box.scrollLeft;
    const y = (v: number) => v - origin.top - box.clientTop + box.scrollTop;
    const t = table.getBoundingClientRect();
    const next: Geometry = {
      top: y(t.top),
      left: x(t.left),
      width: t.width,
      height: t.height,
      columns: firstRowCells(table, columns).map((cell) => x(cell.getBoundingClientRect().right)),
      rows: bodyRows(table).map((row) => y(row.getBoundingClientRect().bottom)),
    };
    setGeometry((g) => (g && JSON.stringify(g) === JSON.stringify(next) ? g : next));
  }, [columns]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever what is drawn changes
  useLayoutEffect(() => {
    if (!tools) {
      setGeometry(null);
      return;
    }
    measure();
    const table = tableRef.current;
    if (!table || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(table);
    for (const row of bodyRows(table)) observer.observe(row);
    return () => observer.disconnect();
  }, [tools, measure, rows, widths, heights]);

  /** Drag an edge: `onMove` gets how far the pointer has gone, `onDone` runs on release. */
  const drag = (
    event: ReactPointerEvent<HTMLElement>,
    axis: "x" | "y",
    onMove: (delta: number) => void,
    onDone: () => void,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const start = axis === "x" ? event.clientX : event.clientY;
    handle.setPointerCapture?.(event.pointerId);
    const move = (e: PointerEvent) => onMove((axis === "x" ? e.clientX : e.clientY) - start);
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      onDone();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  const measuredWidths = () =>
    tableRef.current
      ? firstRowCells(tableRef.current, columns).map((cell) => cell.getBoundingClientRect().width)
      : [];
  const measuredHeight = (r: number) =>
    tableRef.current ? (bodyRows(tableRef.current)[r]?.getBoundingClientRect().height ?? 0) : 0;

  const startColumnDrag = (c: number) => (event: ReactPointerEvent<HTMLElement>) => {
    const measured = measuredWidths();
    let last: number[] | null = null;
    drag(
      event,
      "x",
      (delta) => {
        last = resizeColumn(measured, c, (measured[c] ?? 0) + delta);
        setDraft({ widths: last });
      },
      () => {
        if (last) patch({ columnWidths: last }, "Resize column");
      },
    );
  };
  const startRowDrag = (r: number) => (event: ReactPointerEvent<HTMLElement>) => {
    const from = measuredHeight(r);
    let last: (number | null)[] | undefined | null = null;
    drag(
      event,
      "y",
      (delta) => {
        last = resizeRow(rowHeights, rows.length, r, from + delta);
        setDraft({ heights: last });
      },
      () => {
        if (last !== null) patch({ rowHeights: last }, "Resize row");
      },
    );
  };
  const columnKeys = (c: number) => (event: KeyboardEvent<HTMLElement>) => {
    const step =
      event.key === "ArrowRight" ? KEY_STEP_PX : event.key === "ArrowLeft" ? -KEY_STEP_PX : 0;
    if (!step) return;
    event.preventDefault();
    const measured = measuredWidths();
    patch({ columnWidths: resizeColumn(measured, c, (measured[c] ?? 0) + step) }, "Resize column");
  };
  const rowKeys = (r: number) => (event: KeyboardEvent<HTMLElement>) => {
    const step =
      event.key === "ArrowDown" ? KEY_STEP_PX : event.key === "ArrowUp" ? -KEY_STEP_PX : 0;
    if (!step) return;
    event.preventDefault();
    patch(
      { rowHeights: resizeRow(rowHeights, rows.length, r, measuredHeight(r) + step) },
      "Resize row",
    );
  };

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
          ref={scroller}
          tabIndex={edges.start || edges.end ? 0 : undefined}
          aria-label={caption ? `Table: ${caption}` : "Table"}
          data-testid="table-scroll"
          className="doc-scroll-x relative rounded-card border border-border bg-surface"
        >
          <table
            ref={tableRef}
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
          {/* The edges to drag: over the table, out of its flow, so they move nothing. */}
          {tools && geometry && (
            <div
              className="pointer-events-none absolute"
              style={{
                top: geometry.top,
                left: geometry.left,
                width: geometry.width,
                height: geometry.height,
              }}
            >
              {geometry.columns.map((right, c) => (
                // biome-ignore lint/a11y/useSemanticElements: a draggable splitter, not a rule
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional
                  key={`c${c}`}
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`Resize column ${c + 1}`}
                  aria-valuenow={Math.round(widths?.[c] ?? 0)}
                  aria-valuemin={BLOCK_LIMITS.tableColumnMinPx}
                  aria-valuemax={BLOCK_LIMITS.tableColumnMaxPx}
                  tabIndex={0}
                  title="Drag to resize the column. Double-click to fit the columns to their text."
                  data-testid="column-resize"
                  className="doc-resize-col pointer-events-auto absolute top-0 bottom-0"
                  style={{ left: right - geometry.left }}
                  onPointerDown={startColumnDrag(c)}
                  onDoubleClick={fitColumns}
                  onKeyDown={columnKeys(c)}
                />
              ))}
              {geometry.rows.map((bottom, r) => (
                // biome-ignore lint/a11y/useSemanticElements: a draggable splitter, not a rule
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
                  key={`r${r}`}
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label={`Resize row ${r + 1}`}
                  aria-valuenow={Math.round(heights?.[r] ?? 0)}
                  aria-valuemin={BLOCK_LIMITS.tableRowMinPx}
                  aria-valuemax={BLOCK_LIMITS.tableRowMaxPx}
                  tabIndex={0}
                  title="Drag to resize the row. Double-click to fit it to its text."
                  data-testid="row-resize"
                  className="doc-resize-row pointer-events-auto absolute left-0"
                  style={{
                    top: bottom - geometry.top,
                    // The row handles stop short of the column of row buttons.
                    right: TOOLS_COLUMN_PX,
                  }}
                  onPointerDown={startRowDrag(r)}
                  onDoubleClick={() =>
                    patch({ rowHeights: resizeRow(rowHeights, rows.length, r, null) }, "Fit row")
                  }
                  onKeyDown={rowKeys(r)}
                />
              ))}
            </div>
          )}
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
