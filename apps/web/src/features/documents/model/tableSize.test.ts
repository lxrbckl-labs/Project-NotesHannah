import { BLOCK_LIMITS } from "@notes/schema";
import { describe, expect, it } from "vitest";
import {
  addColumnWidth,
  columnWidthsFor,
  DEFAULT_COLUMN_PX,
  removeColumnWidth,
  removeRowHeight,
  resizeColumn,
  resizeRow,
} from "./tableSize";

describe("table sizes", () => {
  it("sizes to the text until a width is set", () => {
    expect(columnWidthsFor(undefined, 3)).toBeNull();
    expect(columnWidthsFor([null, null], 2)).toBeNull();
    expect(columnWidthsFor([200], 3)).toEqual([200, DEFAULT_COLUMN_PX, DEFAULT_COLUMN_PX]);
    expect(columnWidthsFor([200, 120, 90], 2)).toEqual([200, 120]);
  });

  it("dragging a column keeps the others as they are on screen, within the bounds", () => {
    expect(resizeColumn([100.4, 150.6, 80], 1, 210.2)).toEqual([100, 210, 80]);
    expect(resizeColumn([100, 150], 0, 3)).toEqual([BLOCK_LIMITS.tableColumnMinPx, 150]);
  });

  it("dragging a row sets that row only; fitting it clears it", () => {
    expect(resizeRow(undefined, 3, 1, 70.4)).toEqual([null, 70]);
    expect(resizeRow([null, 70], 3, 1, null)).toBeUndefined();
    expect(resizeRow([40, 70], 2, 0, 1)).toEqual([BLOCK_LIMITS.tableRowMinPx, 70]);
  });

  it("adding and removing columns and rows keeps the sizes in step", () => {
    expect(addColumnWidth(undefined, 2)).toBeUndefined();
    expect(addColumnWidth([120, 90], 2)).toEqual([120, 90, DEFAULT_COLUMN_PX]);
    expect(removeColumnWidth([120, 90, 60], 1)).toEqual([120, 60]);
    expect(removeColumnWidth([120], 0)).toBeUndefined();
    expect(removeRowHeight([null, 50, null, 80], 3)).toEqual([null, 50]);
    expect(removeRowHeight([50], 0)).toBeUndefined();
  });
});
