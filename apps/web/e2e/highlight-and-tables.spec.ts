import { expect, type Locator, type Page, test } from "@playwright/test";

/**
 * Hannah's request of 2026-12-12: "Highlighting is still broken" and "I also want to be able to
 * resize rows and columns in tables".
 *
 * - The first drag across words in a block that is not being typed in selects them (it used to leave
 *   a caret only, so the highlighter had nothing to color).
 * - Pressing on a table does not move it: its edit tools appear once the press is over, so the
 *   press lands in the cell she pressed (a tap used to land a row up, and a drag selected page text
 *   no editor held).
 * - A press anywhere in a cell, padding included, starts typing in that cell.
 * - Column and row edges drag to resize, saved with the table.
 */

const DEMO = "/documents-demo.html?latency=40&mode=edit";

async function open(page: Page) {
  await page.goto(DEMO);
  await expect(page.getByRole("heading", { name: "Beta blockers", level: 1 })).toBeVisible();
}

/** The demo document's first block of a type, as saved. */
async function saved(page: Page, type: string) {
  return page.evaluate(async (type) => {
    const store = window.__docStore;
    if (!store) throw new Error("no store");
    const doc = await store.loadDocument(store.documentIds[0] as string);
    const block = doc.blocks.find((b) => b.type === type);
    return block?.content as Record<string, unknown>;
  }, type);
}

const table = (page: Page) => page.locator('[data-testid="block"][data-type="table"]').first();

/** Where an element is once the page has stopped scrolling it into view (it settles for 0.6s). */
async function steadyBox(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  let last = "";
  let same = 0;
  for (let i = 0; i < 60; i++) {
    const box = await target.boundingBox();
    const now = JSON.stringify(box);
    same = box && now === last ? same + 1 : 0;
    if (box && same >= 4) return box;
    last = now;
    await target.page().waitForTimeout(150);
  }
  throw new Error("the element kept moving");
}

test.describe("computer", () => {
  test.beforeEach(({ browserName: _b }, info) => {
    test.skip(info.project.name !== "computer", "mouse gestures");
  });

  test("the first drag over words selects them, and the highlighter colors them", async ({
    page,
  }) => {
    await open(page);
    const para = page.locator('[data-testid="block"][data-type="paragraph"]').first();
    const field = para.getByTestId("field-main");
    const box = await field.boundingBox();
    if (!box) throw new Error("no paragraph");
    await page.mouse.move(box.x + 2, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 10, { steps: 4 });
    await page.mouse.move(box.x + 150, box.y + 10, { steps: 4 });
    await page.mouse.up();
    const editor = para.getByTestId("editor-main");
    await expect(editor).toBeFocused();
    const selected = await page.evaluate(() => getSelection()?.toString() ?? "");
    expect(selected.length).toBeGreaterThan(4);

    await page
      .getByTestId("format-ribbon")
      .getByRole("button", { name: "Highlight color" })
      .click();
    await page.getByRole("button", { name: "Green highlight" }).click();
    await expect
      .poll(async () => (await editor.locator('mark[data-hue="green"]').allTextContents()).join(""))
      .toBe(selected);
    await expect
      .poll(async () => JSON.stringify(await saved(page, "paragraph")))
      .toContain('"highlight":"green"');
  });

  test("a drag in a table cell selects in that cell's editor, not the page", async ({ page }) => {
    await open(page);
    const t = table(page);
    const box = await steadyBox(t.getByTestId("field-cell-1-1"));
    await page.mouse.move(box.x + 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(t.getByTestId("editor-cell-1-1")).toBeFocused();
    expect((await page.evaluate(() => getSelection()?.toString() ?? "")).length).toBeGreaterThan(2);
    // The edit tools came after the press, without moving the cell under it.
    await expect(t.getByTestId("add-row")).toBeVisible();
  });

  test("a press in a cell's padding types in that cell", async ({ page }) => {
    await open(page);
    const t = table(page);
    const box = await steadyBox(t.getByTestId("table-row").nth(2).getByTestId("table-cell").nth(1));
    // Bottom right corner: padding, below and beside the text.
    await page.mouse.click(box.x + box.width - 4, box.y + box.height - 3);
    await expect(t.getByTestId("editor-cell-2-1")).toBeFocused();
  });

  test("column and row edges drag to resize, and the sizes are saved", async ({ page }) => {
    await open(page);
    const t = table(page);
    await t.scrollIntoViewIfNeeded();
    await t.getByTestId("field-cell-1-0").click({ position: { x: 4, y: 6 } });
    const handles = t.getByTestId("column-resize");
    await expect(handles).toHaveCount(
      await t.getByTestId("table-row").first().getByTestId("table-cell").count(),
    );

    const firstCell = t.getByTestId("table-row").first().getByTestId("table-cell").first();
    const before = (await firstCell.boundingBox())?.width ?? 0;
    const edge = await handles.first().boundingBox();
    if (!edge) throw new Error("no column edge");
    await page.mouse.move(edge.x + edge.width / 2, edge.y + 20);
    await page.mouse.down();
    await page.mouse.move(edge.x + edge.width / 2 + 40, edge.y + 20, { steps: 5 });
    await page.mouse.move(edge.x + edge.width / 2 + 80, edge.y + 20, { steps: 5 });
    await page.mouse.up();
    await expect
      .poll(async () => ((await saved(page, "table")).columnWidths as number[] | undefined)?.[0])
      .toBeGreaterThan(before + 60);
    await expect
      .poll(async () => (await firstCell.boundingBox())?.width ?? 0)
      .toBeGreaterThan(before + 60);

    const row = t.getByTestId("table-row").nth(1);
    const rowBefore = (await row.boundingBox())?.height ?? 0;
    const rowEdge = await t.getByTestId("row-resize").nth(1).boundingBox();
    if (!rowEdge) throw new Error("no row edge");
    await page.mouse.move(rowEdge.x + 30, rowEdge.y + rowEdge.height / 2);
    await page.mouse.down();
    await page.mouse.move(rowEdge.x + 30, rowEdge.y + rowEdge.height / 2 + 50, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(
        async () => ((await saved(page, "table")).rowHeights as (number | null)[] | undefined)?.[1],
      )
      .toBeGreaterThan(rowBefore + 30);
    await expect
      .poll(async () => (await row.boundingBox())?.height ?? 0)
      .toBeGreaterThan(rowBefore + 30);

    // Read mode keeps the sizes.
    await page.getByRole("button", { name: "Read", exact: true }).click();
    await expect
      .poll(async () => (await firstCell.boundingBox())?.width ?? 0)
      .toBeGreaterThan(before + 60);

    // Back in Edit, "Fit columns to text" lets the columns size to their text again.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await t.getByTestId("field-cell-1-0").click({ position: { x: 4, y: 6 } });
    await t.getByTestId("fit-columns").click();
    await expect.poll(async () => (await saved(page, "table")).columnWidths).toBeUndefined();
  });
});

/**
 * Hannah's request of 2026-12-13: "i am still not able to resize the rows and columns in tables".
 * Most of her tables are comparisons, which had no edges to drag; and the edges showed only once a
 * table had been clicked. Now every table in Edit mode shows them, comparisons included.
 */
test.describe("computer: comparisons and finding the edges", () => {
  test.beforeEach(({ browserName: _b }, info) => {
    test.skip(info.project.name !== "computer", "mouse gestures");
  });

  const comparison = (page: Page) =>
    page.locator('[data-testid="block"][data-type="comparison_table"]').first();

  test("a table in Edit mode shows its edges before it is clicked", async ({ page }) => {
    await open(page);
    const t = table(page);
    await t.scrollIntoViewIfNeeded();
    await expect(t.getByTestId("column-resize").first()).toBeAttached();
    await expect(t.getByTestId("row-resize").first()).toBeAttached();
    // Read mode has none.
    await page.getByRole("button", { name: "Read", exact: true }).click();
    await expect(t.getByTestId("column-resize")).toHaveCount(0);
  });

  test("a comparison's column and row edges drag to resize, and the sizes are saved", async ({
    page,
  }) => {
    await open(page);
    const t = comparison(page);
    await t.scrollIntoViewIfNeeded();
    const attributes = (await saved(page, "comparison_table")).attributes as string[];
    const handles = t.getByTestId("column-resize");
    // The drug column, then one per attribute; shown without clicking the comparison first.
    await expect(handles).toHaveCount(attributes.length + 1);

    const firstAttribute = t.getByTestId("comparison-row").first().locator("td").first();
    const before = (await steadyBox(firstAttribute)).width;
    const edge = await steadyBox(handles.nth(1));
    await page.mouse.move(edge.x + edge.width / 2, edge.y + 20);
    await page.mouse.down();
    await page.mouse.move(edge.x + edge.width / 2 + 40, edge.y + 20, { steps: 5 });
    await page.mouse.move(edge.x + edge.width / 2 + 80, edge.y + 20, { steps: 5 });
    await page.mouse.up();
    await expect
      .poll(
        async () =>
          ((await saved(page, "comparison_table")).columnWidths as number[] | undefined)?.[1],
      )
      .toBeGreaterThan(before + 60);
    await expect
      .poll(async () => (await firstAttribute.boundingBox())?.width ?? 0)
      .toBeGreaterThan(before + 60);

    const row = t.getByTestId("comparison-row").first();
    const rowBefore = (await steadyBox(row)).height;
    const rowEdge = await steadyBox(t.getByTestId("row-resize").first());
    await page.mouse.move(rowEdge.x + 30, rowEdge.y + rowEdge.height / 2);
    await page.mouse.down();
    await page.mouse.move(rowEdge.x + 30, rowEdge.y + rowEdge.height / 2 + 50, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(
        async () =>
          (
            (await saved(page, "comparison_table")).rowHeights as (number | null)[] | undefined
          )?.[0],
      )
      .toBeGreaterThan(rowBefore + 30);

    // Read mode keeps the sizes; "Fit columns to text" in Edit lets them size to their text again.
    await page.getByRole("button", { name: "Read", exact: true }).click();
    await expect
      .poll(async () => (await firstAttribute.boundingBox())?.width ?? 0)
      .toBeGreaterThan(before + 60);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await t.getByTestId("comparison-row").first().locator("th").first().click();
    await t.getByTestId("fit-columns").click();
    await expect
      .poll(async () => (await saved(page, "comparison_table")).columnWidths)
      .toBeUndefined();
  });
});

test.describe("tablet", () => {
  test.beforeEach(({ browserName: _b }, info) => {
    test.skip(info.project.name !== "tablet", "touch");
  });

  test("the first tap on a table lands in the cell she tapped", async ({ page }) => {
    await open(page);
    const t = table(page);
    await t.scrollIntoViewIfNeeded();
    await t.getByTestId("field-cell-1-0").tap({ position: { x: 6, y: 6 } });
    await expect(t.getByTestId("editor-cell-1-0")).toBeFocused();
    await expect(t.getByTestId("add-row")).toBeVisible();
  });
});
