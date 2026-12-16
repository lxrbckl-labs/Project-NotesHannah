import type { BlockOf, RichText } from "@notes/schema";
import { BLOCK_LIMITS, richTextToPlain } from "@notes/schema";
import {
  type ColumnDef,
  columnPinningFeature,
  columnVisibilityFeature,
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  EyeOff,
  MoveHorizontal,
  PanelLeft,
  PanelTop,
  Plus,
} from "lucide-react";
import { useMemo } from "react";
import { Tooltip } from "../../../components/ui/tooltip";
import { cn } from "../../../lib/cn";
import { RichField } from "../editor/RichField";
import { addColumnWidth, removeColumnWidth, removeRowHeight } from "../model/tableSize";
import { useScrollEdges } from "../ui/hooks";
import { RemoveButton, useBlockEdit } from "./common";
import { RichTextView } from "./RichText";
import {
  TABLE_BAR,
  TABLE_BAR_ITEM,
  TABLE_BAR_LINE,
  TABLE_BAR_ON,
  TABLE_UNDER_BAR,
} from "./tableBar";
import { useTableResize } from "./tableResize";

/** The width of the column of row buttons shown while the table is being edited. */
const TOOLS_COLUMN_PX = 36;

/**
 * What TanStack Table runs for a table block: which rows show in what order (sorting), which columns
 * show (hiding), and which stay put while the rest scroll (pinning). The cells, their look and the
 * edges to drag are ours.
 */
const features = tableFeatures({
  rowSortingFeature,
  columnVisibilityFeature,
  columnPinningFeature,
  sortedRowModel: createSortedRowModel(),
});

/** A body row: its cells, and where it sits in the block's own rows (sorting moves it on screen only). */
interface BodyRow {
  index: number;
  cells: RichText[];
}

/** "10 mg" after "9 mg", and no difference between upper and lower case. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const columnIndex = (id: string) => Number(id.slice(1));

const HEAD_TOOL =
  "inline-flex size-6 items-center justify-center rounded-control text-text-muted hover:bg-surface hover:text-text focus-visible:opacity-100 pointer-coarse:size-9";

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

  // The header row is not data: it stays on top however the rest is sorted.
  const data = useMemo<BodyRow[]>(
    () =>
      rows
        .map((cells, index) => ({ index, cells }))
        .filter((row) => !(headerRow && row.index === 0)),
    [rows, headerRow],
  );
  const columnDefs = useMemo<ColumnDef<typeof features, BodyRow>[]>(
    () =>
      Array.from({ length: columns }, (_, c) => ({
        id: `c${c}`,
        accessorFn: (row: BodyRow) => richTextToPlain(row.cells[c] ?? []),
        sortFn: (a, b, id) => collator.compare(a.getValue<string>(id), b.getValue<string>(id)),
      })),
    [columns],
  );
  // The header column stays in view while a wide table scrolls sideways.
  const columnPinning = useMemo(
    () => ({ start: headerColumn ? ["c0"] : [], end: [] }),
    [headerColumn],
  );
  const table = useTable({
    features,
    data,
    columns: columnDefs,
    state: { columnPinning },
    getRowId: (row) => String(row.index),
  });
  // Sorting and hiding are ways to read a table. While editing, every row and column shows where
  // it is saved, so a cell, an edge or a Remove button is never the wrong one.
  const view = !editing;
  const shownColumns = (view ? table.getVisibleLeafColumns() : table.getAllLeafColumns()).map(
    (column) => ({ column, c: columnIndex(column.id) }),
  );
  const bodyRows = (view ? table.getRowModel() : table.getCoreRowModel()).rows;
  const shownRows = [
    ...(headerRow && rows[0] ? [{ index: 0, cells: rows[0] }] : []),
    ...bodyRows.map((row) => row.original),
  ];
  const hidden = columns - shownColumns.length;
  const canSort = view && headerRow && data.length > 1;
  const canHide = view && headerRow && shownColumns.length > 1;

  const edges = useScrollEdges(resize.scroller);

  const tableWidth = widths
    ? shownColumns.reduce((sum, { c }) => sum + (widths[c] ?? 0), 0) + (tools ? TOOLS_COLUMN_PX : 0)
    : undefined;

  return (
    <figure className="m-0">
      {/* The table's own bar, joined to its top edge while it is being edited: rows, columns and which
          are headings. It wraps onto a second line on a narrow page rather than scrolling. */}
      {tools && (
        <div role="toolbar" aria-label="Table" data-testid="table-bar" className={TABLE_BAR}>
          <button type="button" data-testid="add-row" onClick={addRow} className={TABLE_BAR_ITEM}>
            <Plus aria-hidden className="size-4" /> Row
          </button>
          {columns < BLOCK_LIMITS.tableColumns && (
            <button
              type="button"
              data-testid="add-column"
              onClick={addColumn}
              className={TABLE_BAR_ITEM}
            >
              <Plus aria-hidden className="size-4" /> Column
            </button>
          )}
          <span aria-hidden className={TABLE_BAR_LINE} />
          <button
            type="button"
            aria-pressed={headerRow}
            onClick={() => patch({ headerRow: !headerRow }, "Header row")}
            className={cn(TABLE_BAR_ITEM, headerRow && TABLE_BAR_ON)}
          >
            <PanelTop aria-hidden className="size-4" /> Header row
          </button>
          <button
            type="button"
            aria-pressed={headerColumn}
            onClick={() => patch({ headerColumn: !headerColumn }, "Header column")}
            className={cn(TABLE_BAR_ITEM, headerColumn && TABLE_BAR_ON)}
          >
            <PanelLeft aria-hidden className="size-4" /> Header column
          </button>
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
      {/*
       * A wide table scrolls sideways inside its own rounded box (with touch scrolling); the
       * box never pokes out of the block, whose rendering is clipped to it. Soft shadows at
       * the edges say there is more to the side.
       */}
      <div
        className="doc-table-wrap"
        data-bar={tools ? "true" : undefined}
        data-more-start={edges.start ? "true" : undefined}
        data-more-end={edges.end ? "true" : undefined}
      >
        {/* A named region: a scrollable box must be reachable (and scrollable) by keyboard. */}
        <section
          ref={resize.scroller}
          tabIndex={edges.start || edges.end ? 0 : undefined}
          aria-label={caption ? `Table: ${richTextToPlain(caption)}` : "Table"}
          data-testid="table-scroll"
          className={cn(
            "doc-scroll-x relative rounded-card border border-border-strong bg-surface",
            tools && TABLE_UNDER_BAR,
          )}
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
                {shownColumns.map(({ c }) => (
                  <col key={c} style={{ width: widths[c] }} />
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
              {shownRows.map(({ index: r, cells: row }, at) => {
                const height = heights?.[r];
                const top = headerRow && r === 0;
                // Every second body row is shaded, counted as shown: sorting keeps the stripes even.
                const stripe = (at - (headerRow ? 1 : 0)) % 2 === 1;
                return (
                  <tr key={r} data-testid="table-row" style={height ? { height } : undefined}>
                    {shownColumns.map(({ column, c }, position) => {
                      const cell = row[c] ?? [];
                      const header = top || (headerColumn && c === 0);
                      const Cell = header ? "th" : "td";
                      const field = `cell-${r}-${c}`;
                      const sorted = top ? column.getIsSorted() : false;
                      const pinned = view && column.getIsPinned() === "start";
                      return (
                        <Cell
                          key={c}
                          scope={header ? (top ? "col" : "row") : undefined}
                          aria-sort={
                            top && canSort
                              ? sorted === "asc"
                                ? "ascending"
                                : sorted === "desc"
                                  ? "descending"
                                  : "none"
                              : undefined
                          }
                          data-testid="table-cell"
                          data-pinned={pinned ? "true" : undefined}
                          className={cn(
                            "doc-cell group/cell border-border px-3.5 py-2.5 text-left align-top",
                            !sized && "min-w-28",
                            // A striped card: a shaded heading row, every second row shaded, and no
                            // lines between cells while reading. Editing brings the cell edges back,
                            // so it is plain where one cell ends and where an edge can be dragged.
                            editing && at > 0 && "border-t",
                            editing && position > 0 && "border-l",
                            top
                              ? "border-b border-border-strong bg-(--doc-table-head) text-caption font-semibold tracking-wide text-text uppercase"
                              : stripe
                                ? "bg-(--doc-table-stripe)"
                                : "bg-surface",
                            !top && (header ? "font-semibold" : "font-normal"),
                            editing && "cursor-text",
                            pinned && "sticky left-0 z-[1]",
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
                          <div
                            className={cn(top && (canSort || canHide) && "flex items-start gap-1")}
                          >
                            <div
                              className={cn(
                                "doc-cell-text",
                                !sized && "max-w-80",
                                top && "min-w-0 flex-1",
                              )}
                            >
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
                            {/* Reading tools for the column, in its heading: sort the rows by it, or
                              put it out of sight to test herself. Buttons of their own, since a press
                              on the heading's words may open a source or a concept. */}
                            {top && (canSort || canHide) && (
                              <span
                                data-testid="column-tools"
                                className="-my-0.5 -mr-2 flex shrink-0 items-center print:hidden"
                              >
                                {canSort && (
                                  <Tooltip
                                    content={
                                      sorted === "asc"
                                        ? "Sorted A to Z. Press for Z to A"
                                        : sorted === "desc"
                                          ? "Sorted Z to A. Press for the saved order"
                                          : "Sort the rows by this column"
                                    }
                                  >
                                    <button
                                      type="button"
                                      aria-label={`Sort by column ${c + 1}`}
                                      data-testid="column-sort"
                                      data-sorted={sorted || undefined}
                                      onClick={() => column.toggleSorting()}
                                      className={cn(
                                        HEAD_TOOL,
                                        sorted ? "text-accent" : "opacity-60 hover:opacity-100",
                                      )}
                                    >
                                      {sorted === "asc" ? (
                                        <ArrowUp className="size-3.5" />
                                      ) : sorted === "desc" ? (
                                        <ArrowDown className="size-3.5" />
                                      ) : (
                                        <ArrowUpDown className="size-3.5" />
                                      )}
                                    </button>
                                  </Tooltip>
                                )}
                                {canHide && (
                                  <Tooltip content="Hide this column">
                                    <button
                                      type="button"
                                      aria-label={`Hide column ${c + 1}`}
                                      data-testid="column-hide"
                                      onClick={() => column.toggleVisibility(false)}
                                      className={cn(HEAD_TOOL, "opacity-60 hover:opacity-100")}
                                    >
                                      <EyeOff className="size-3.5" />
                                    </button>
                                  </Tooltip>
                                )}
                              </span>
                            )}
                          </div>
                        </Cell>
                      );
                    })}
                    {tools && (
                      <td
                        className={cn(
                          // Clipped: the button's enlarged press area must not widen what the box can scroll to.
                          "relative w-9 overflow-hidden border-l border-border bg-surface-muted/50 p-0 text-center align-middle",
                          at > 0 && "border-t",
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
      {view && hidden > 0 && (
        <div className="mt-2 print:hidden">
          <button
            type="button"
            data-testid="show-columns"
            onClick={() => table.resetColumnVisibility(true)}
            className="inline-flex min-h-9 items-center rounded-control px-3 text-label font-medium text-accent hover:bg-surface-muted pointer-coarse:min-h-11"
          >
            {hidden === 1 ? "Show 1 hidden column" : `Show ${hidden} hidden columns`}
          </button>
        </div>
      )}
      {/* A caption saved before captions went away still shows; there is no field to write one. */}
      {caption && (
        <figcaption className="mt-2 text-center text-label text-text-muted">
          <RichTextView value={caption} block={block} />
        </figcaption>
      )}
    </figure>
  );
}
