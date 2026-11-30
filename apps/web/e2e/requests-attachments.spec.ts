import { expect, type Page, test } from "@playwright/test";
import { expectNoSideScroll, openDemo, opened } from "./requests-helpers";

/** Files attached to a request, in the Requests demo (uploads are simulated there). */

const pdf = (name: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(`%PDF-1.4\n% ${name}\n`),
});

/** Drop files on an element the way a browser does: dragover, then drop with a DataTransfer. */
async function dropFiles(page: Page, testId: string, names: string[]) {
  const transfer = await page.evaluateHandle((list: string[]) => {
    const dt = new DataTransfer();
    for (const name of list) {
      dt.items.add(new File([`%PDF-1.4 ${name}`], name, { type: "application/pdf" }));
    }
    return dt;
  }, names);
  const target = page.getByTestId(testId);
  await target.dispatchEvent("dragover", { dataTransfer: transfer });
  await expect(target).toHaveAttribute("data-drop", "over");
  await target.dispatchEvent("drop", { dataTransfer: transfer });
}

test.describe("attaching files to a request", () => {
  test("attaches two files, removes one, leaves the request and shows the file on its card", async ({
    page,
  }) => {
    await openDemo(page);
    await page.getByTestId("new-request").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("attachments")).toContainText("up to 20");
    await dialog
      .getByTestId("attach-input")
      .setInputFiles([pdf("Week 9 slides.pdf"), pdf("Week 9 handout.pdf")]);
    const rows = dialog.getByTestId("attachment");
    await expect(rows).toHaveCount(2);
    // Sending waits for the uploads.
    await expect(dialog.getByRole("button", { name: "Leave request" })).toBeDisabled();
    await expect(rows.nth(0)).toHaveAttribute("data-status", "done");
    await expect(rows.nth(1)).toHaveAttribute("data-status", "done");
    await dialog.getByRole("button", { name: "Remove Week 9 slides.pdf" }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Week 9 handout.pdf");
    await dialog.getByTestId("message").fill("Make a study guide from this handout");
    await dialog.getByRole("button", { name: "Leave request" }).click();
    await expect(dialog.getByTestId("composer-done")).toBeVisible();
    await dialog.getByRole("button", { name: "Done", exact: true }).click();

    const card = page.getByTestId("request-card").first();
    await expect(card).toContainText("Make a study guide from this handout");
    const files = card.getByTestId("request-attachments");
    await expect(files).toContainText("1 file attached");
    await expect(files.getByTestId("request-attachment")).toHaveCount(1);
    await files.getByRole("button", { name: "Open Week 9 handout.pdf" }).click();
    const last = (await opened(page)).at(-1);
    expect(last?.kind).toBe("source");
    await expectNoSideScroll(page);
  });

  test("takes dropped files, retries one that failed, and sends files without a message", async ({
    page,
  }) => {
    await openDemo(page);
    await page.getByTestId("new-request").click();
    const dialog = page.getByRole("dialog");
    await dropFiles(page, "composer-form", ["Lecture 10.pdf", "broken scan.pdf"]);
    const rows = dialog.getByTestId("attachment");
    await expect(rows).toHaveCount(2);
    const broken = rows.filter({ hasText: "broken scan.pdf" });
    await expect(broken).toHaveAttribute("data-status", "error");
    await expect(broken.getByRole("alert")).toContainText("connection dropped");
    await expect(dialog.getByTestId("attachments-wait")).toContainText("Retry or remove");
    await expect(dialog.getByRole("button", { name: "Leave request" })).toBeDisabled();
    await broken.getByRole("button", { name: "Retry broken scan.pdf" }).click();
    await expect(broken).toHaveAttribute("data-status", "done");
    await expect(rows.filter({ hasText: "Lecture 10.pdf" })).toHaveAttribute("data-status", "done");
    // No quick action and no words: the files are the request.
    await dialog.getByRole("button", { name: "Leave request" }).click();
    await dialog.getByRole("button", { name: "Done", exact: true }).click();
    const card = page.getByTestId("request-card").first();
    await expect(card.getByTestId("request-message")).toHaveText("Work from the attached files");
    await expect(card.getByTestId("request-attachment")).toHaveCount(2);
  });

  test("a seeded request shows a file that went to the trash as gone", async ({ page }) => {
    await openDemo(page);
    const card = page.getByTestId("request-card").filter({ hasText: "ARBs handout.pdf" });
    await expect(card.getByTestId("request-attachments")).toContainText("2 files attached");
    await expect(card.locator('[data-state="trashed"]')).toContainText("(in the trash)");
  });
});
