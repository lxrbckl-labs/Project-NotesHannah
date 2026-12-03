import { expect, type Locator, type Page, test } from "@playwright/test";

/**
 * The document's one bar: in Edit mode the formatting tools share the row with the document's own
 * controls (panels, view, history, Read and Edit). It is checked at the widths she uses, with
 * the app's library sidebar (264px, stood in for by a margin on the demo page) and the document's side
 * panels open and closed: one row, as tall as in Read mode, nothing running past its edge, the Read
 * and Edit switch in the same place in both modes, and what does not fit in "More", still working.
 *
 * DOC_BAR_SHOTS=<dir> also saves a picture of the bar in each case.
 */

const DEMO = "/documents-demo.html?latency=40";
const SHOTS = process.env.DOC_BAR_SHOTS;
const SIDEBAR = 264;

test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(info.project.name !== "computer", "one project walks the widths");
});

async function open(page: Page, width: number, sidebar: boolean, mode: "read" | "edit") {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${DEMO}&mode=${mode}`);
  if (sidebar) await page.addStyleTag({ content: `#root { margin-left: ${SIDEBAR}px; }` });
  await expect(page.getByRole("heading", { name: "Beta blockers", level: 1 })).toBeVisible();
}

/** The caret in the first paragraph, so the tools are live. */
async function typeInParagraph(page: Page) {
  const para = page.locator('[data-testid="block"][data-type="paragraph"]').first();
  await para.getByTestId("field-main").click({ position: { x: 20, y: 10 } });
  await expect(para.getByTestId("editor-main")).toBeFocused();
  await expect(page.getByTestId("format-ribbon")).toHaveAttribute("data-live", "true");
}

async function choose(page: Page, name: string) {
  await page.getByTestId("view-button").click();
  const menu = page.getByTestId("view-menu");
  await menu.getByRole("radio", { name, exact: true }).click();
  if (await menu.isVisible()) await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
}

async function setPanels(page: Page, open: boolean) {
  for (const id of ["outline-button", "notes-button"]) {
    const button = page.getByTestId(id);
    if ((await button.getAttribute("aria-pressed")) !== String(open)) await button.click();
    await expect(button).toHaveAttribute("aria-pressed", String(open));
  }
}

const box = async (target: Locator) => {
  const b = await target.boundingBox();
  if (!b) throw new Error("not on screen");
  return b;
};

/** Nothing in the bar runs past it or is cut off, and the page does not scroll sideways. */
async function fits(page: Page, what: string) {
  const bar = page.getByTestId("doc-bar");
  const overflow = await bar.evaluate((el) => {
    const out: string[] = [];
    const check = (e: Element) => {
      if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.getAttribute("data-testid")} scrolls`);
    };
    check(el);
    for (const e of el.querySelectorAll('[data-testid="doc-toolbar"], [data-fit]')) check(e);
    const edge = el.getBoundingClientRect();
    for (const control of el.querySelectorAll("button")) {
      const r = control.getBoundingClientRect();
      if (r.width === 0) continue;
      if (
        r.left < edge.left - 0.5 ||
        r.right > edge.right + 0.5 ||
        r.top < edge.top - 0.5 ||
        r.bottom > edge.bottom + 0.5
      )
        out.push(`${control.getAttribute("aria-label") ?? control.textContent} is cut off`);
    }
    // Controls never sit on top of one another (a group overflowing under the next one).
    const rects = [...el.querySelectorAll('[data-testid="doc-toolbar"] button')]
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0);
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]?.r as DOMRect;
        const c = rects[j]?.r as DOMRect;
        const nested =
          rects[i]?.b.contains(rects[j]?.b as Node) || rects[j]?.b.contains(rects[i]?.b as Node);
        if (!nested && a.left < c.right - 1 && c.left < a.right - 1)
          out.push(
            `${rects[i]?.b.getAttribute("aria-label")} overlaps ${rects[j]?.b.getAttribute("aria-label")}`,
          );
      }
    return out;
  });
  expect(overflow, what).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    `${what}: the page scrolls sideways`,
  ).toBe(true);
}

async function shoot(page: Page, name: string) {
  if (!SHOTS) return;
  const bar = await box(page.getByTestId("doc-bar"));
  await page.screenshot({
    path: `${SHOTS}/${name}.png`,
    clip: { x: 0, y: 0, width: page.viewportSize()?.width ?? 0, height: bar.y + bar.height + 90 },
  });
}

for (const width of [1440, 1280, 1024, 820]) {
  for (const sidebar of [false, true]) {
    for (const panels of [true, false]) {
      const name = `${width}${sidebar ? "-sidebar" : ""}${panels ? "-panels" : ""}`;
      test(`one bar at ${name}`, async ({ page }) => {
        await open(page, width, sidebar, "read");
        await setPanels(page, false);
        await page.getByTestId("mode-toggle").click();
        // The caret in a paragraph, so the tools are live; then the panels as this case has them.
        await typeInParagraph(page);
        await page.getByTestId("mode-read").click();
        await setPanels(page, panels);
        const bar = page.getByTestId("doc-bar");
        const read = await box(bar);
        const readMode = await box(page.getByTestId("mode-read"));
        const editMode = await box(page.getByTestId("mode-toggle"));
        await expect(page.getByTestId("format-ribbon")).toHaveCount(0);
        await fits(page, `${name} read`);
        if (!sidebar && panels) await shoot(page, `${width}-read`);

        await page.getByTestId("mode-toggle").click();
        await expect(page.getByTestId("mode-toggle")).toHaveAttribute("aria-pressed", "true");
        // The formatting tools are in the document's bar: one toolbar, one row.
        const ribbon = page.getByTestId("doc-toolbar").getByTestId("format-ribbon");
        await expect(ribbon).toBeVisible();
        await expect(page.locator('[role="toolbar"]:visible')).toHaveCount(1);
        // With the panels shut the paragraph is free to tap: the tools come alive, as she sees them.
        if (!panels) await typeInParagraph(page);
        await fits(page, `${name} edit`);
        const edit = await box(bar);
        expect(edit.height, `${name}: as tall as in Read mode`).toBe(read.height);
        expect(edit.y).toBe(read.y);
        // The switch has not moved under the pointer.
        expect(await box(page.getByTestId("mode-read"))).toEqual(readMode);
        expect(await box(page.getByTestId("mode-toggle"))).toEqual(editMode);
        await shoot(page, `${name}-edit`);
        // Every tool is in the bar or in More: bold, italic, underline and the style go last.
        const inBar = await ribbon.getByRole("button", { name: "Bold", exact: true }).count();
        const style = await ribbon.getByTestId("block-style").count();
        if (inBar === 0 || style === 0) {
          await ribbon.getByTestId("ribbon-more").click();
          for (const id of inBar === 0 ? ["bold", "italic", "underline"] : [])
            await expect(page.getByTestId(`more-${id}`)).toBeVisible();
          if (style === 0) await expect(page.getByTestId("more-style")).toBeVisible();
          await page.keyboard.press("Escape");
        }
        console.log(name, "fold", await ribbon.getAttribute("data-fold"));
      });
    }
  }
}

test("on a phone the bar is the document's controls; the tools ride above the keyboard", async ({
  page,
}) => {
  await open(page, 390, false, "edit");
  await expect(page.getByTestId("format-ribbon")).toHaveCount(0);
  const read = await box(page.getByTestId("doc-bar"));
  await fits(page, "390 edit");
  const para = page.locator('[data-testid="block"][data-type="paragraph"]').first();
  await para.getByTestId("field-main").click({ position: { x: 20, y: 10 } });
  await expect(para.getByTestId("editor-main")).toBeFocused();
  // The phone keeps its dock with the formatting tools while she types.
  await expect(page.getByTestId("format-toolbar")).toBeVisible();
  await expect(
    page.getByTestId("format-toolbar").getByRole("button", { name: "Bold", exact: true }),
  ).toBeVisible();
  await fits(page, "390 typing");
  await shoot(page, "390-edit");
  await page.getByTestId("mode-read").click();
  expect((await box(page.getByTestId("doc-bar"))).height).toBe(read.height);
  await fits(page, "390 read");
  await shoot(page, "390-read");
});

test("page widths and table densities leave the bar whole", async ({ page }) => {
  for (const width of [1440, 1024]) {
    await open(page, width, true, "edit");
    await typeInParagraph(page);
    for (const density of ["Dense", "Comfortable"]) {
      await choose(page, density);
      for (const choice of ["Normal", "Wide", "Full screen"]) {
        await choose(page, choice);
        await fits(page, `${width} ${density} ${choice}`);
        await expect(page.getByTestId("doc-bar")).toBeVisible();
        if (width === 1024 && choice === "Full screen" && density === "Dense")
          await shoot(page, "1024-sidebar-full-edit");
      }
      await page.getByTestId("exit-full-screen").click();
    }
  }
});

test("the bar stays in sight while the page scrolls", async ({ page }) => {
  await open(page, 1280, false, "edit");
  const before = await box(page.getByTestId("doc-bar"));
  await page.getByTestId("doc-scroller").evaluate((el) => el.scrollTo({ top: 3000 }));
  await expect(page.getByRole("heading", { name: "Beta blockers", level: 1 })).not.toBeInViewport();
  expect(await box(page.getByTestId("doc-bar"))).toEqual(before);
});

test("short of room, More holds the rest and it all still works", async ({ page }) => {
  await open(page, 1280, true, "edit");
  const ribbon = page.getByTestId("format-ribbon");
  const para = page.locator('[data-testid="block"][data-type="paragraph"]').first();
  await para.getByTestId("field-main").click({ position: { x: 20, y: 10 } });
  const editor = para.getByTestId("editor-main");
  await expect(editor).toBeFocused();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
  await page.keyboard.type(" Bold words");
  await page.keyboard.press("Shift+ArrowLeft");
  for (let i = 0; i < 9; i++) await page.keyboard.press("Shift+ArrowLeft");

  // Bold from the bar keeps the selection and the caret in the text.
  await ribbon.getByRole("button", { name: "Bold", exact: true }).click();
  await expect(editor.locator("strong", { hasText: "Bold words" })).toBeVisible();
  await expect(editor).toBeFocused();

  // The lists and indent are in More, with their keys.
  const more = page.getByTestId("ribbon-more");
  await expect(more).toBeVisible();
  await expect(ribbon.getByRole("button", { name: "Indent", exact: true })).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  const list = page.locator('[data-testid="block"][data-type="bulleted_list"]', {
    hasText: "two",
  });
  await expect(list).toHaveCount(1);
  await more.click();
  const indent = page.getByTestId("more-indent");
  await expect(indent).toContainText("Tab");
  await indent.click();
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const store = window.__docStore;
        if (!store) throw new Error("no store");
        const doc = await store.loadDocument(store.documentIds[0] as string);
        const made = doc.blocks.find(
          (b) => b.type === "bulleted_list" && JSON.stringify(b.content).includes('"two"'),
        );
        return (made?.content as { items: Array<{ indent?: number }> } | undefined)?.items[1]
          ?.indent;
      }),
    )
    .toBe(1);
  // The caret went back to the text.
  await expect(list.locator('[contenteditable="true"]')).toBeFocused();

  // The cheat sheet opens from More too.
  await more.click();
  await page.getByTestId("more-shortcuts").click();
  await expect(page.getByTestId("shortcut-list")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("shortcut-list")).toBeHidden();
  await shoot(page, "1280-sidebar-more");
});

test("the save state sits under the title; a failed save shows in the bar once that is out of sight", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${DEMO}&fail=1&mode=edit`);
  const status = page.getByTestId("save-status");
  await expect(status).toBeVisible();
  // Under the heading, not in the bar.
  await expect(page.getByTestId("doc-bar").getByTestId("save-status")).toHaveCount(0);
  const heading = await box(page.getByRole("heading", { name: "Beta blockers", level: 1 }));
  expect((await box(status)).y).toBeGreaterThan(heading.y);
  await typeInParagraph(page);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
  await page.keyboard.type(" Remember this");
  await page.keyboard.press("Escape");
  await expect(status).toHaveAttribute("data-status", "failed");
  await expect(status.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(page.getByTestId("save-alert")).toHaveCount(0);
  await page.getByTestId("doc-scroller").evaluate((el) => el.scrollTo({ top: 3000 }));
  const alert = page.getByTestId("save-alert");
  await expect(alert).toBeVisible();
  await expect(alert).toHaveAccessibleName("Not saved: retry saving");
  await fits(page, "save alert");
  await shoot(page, "1280-save-alert");
  await page.getByTestId("doc-scroller").evaluate((el) => el.scrollTo({ top: 0 }));
  await expect(alert).toHaveCount(0);
});

test("the full screen button in Read mode turns full screen on and off, as the View menu does", async ({
  page,
}) => {
  await open(page, 1280, false, "read");
  const button = page.getByTestId("doc-toolbar").getByTestId("full-screen-button");
  const html = page.locator("html");
  await expect(button).toHaveAccessibleName("Full screen");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await expect(html).toHaveAttribute("data-doc-page", "full");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(button).toHaveAccessibleName("Leave full screen");
  // The View menu agrees.
  await page.getByTestId("view-button").click();
  await expect(
    page.getByTestId("view-menu").getByRole("radio", { name: "Full screen", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await fits(page, "full screen");
  await shoot(page, "1280-read-full");
  await button.click();
  await expect(html).not.toHaveAttribute("data-doc-page", "full");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect(button).toHaveAccessibleName("Full screen");
});
