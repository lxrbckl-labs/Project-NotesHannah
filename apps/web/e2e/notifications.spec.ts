import { expect, type Page, test } from "@playwright/test";
import { openSettings, signIn } from "./helpers";

/**
 * Notifications (features/notifications): a message left for her about work done in her account. A new one
 * is a card in the bottom right corner that stays until she closes it; all of them are kept behind the
 * notifications button until she clears the list.
 */

const cards = (page: Page) => page.getByTestId("notification-card");

/** Leave one (as whoever looks after the app would), then let the app ask for news as it does on coming back. */
async function leave(page: Page, title: string, extra: Record<string, unknown> = {}) {
  await page.evaluate(
    async (input) => {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (response.status !== 201) throw new Error(`leave: ${response.status}`);
      // What the browser sends when she comes back to the window: the app then asks for news.
      window.dispatchEvent(new Event("focus"));
    },
    { title, ...extra },
  );
}

test("a new notification is a card in the corner that stays until she closes it", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await expect(cards(page)).toHaveCount(0);
  await leave(page, "Your KU clinic notes are ready", {
    body: "Two lectures under Spring 2027.\nEach has practice questions.",
  });
  const card = cards(page).first();
  await expect(card).toContainText("Your KU clinic notes are ready");
  await expect(card).toContainText("Each has practice questions.");
  // In the bottom right corner (across the bottom on a phone, above the tab bar).
  const box = await card.boundingBox();
  const size = page.viewportSize();
  if (!box || !size) throw new Error("no card");
  expect(size.height - (box.y + box.height)).toBeLessThan(120);
  if (testInfo.project.name !== "phone") {
    expect(size.width - (box.x + box.width)).toBeLessThan(40);
    expect(box.x).toBeGreaterThan(size.width / 2);
  }
  // It does not go away by itself (a toast is gone in four seconds).
  await page.waitForTimeout(6_000);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Close this notification" }).click();
  await expect(cards(page)).toHaveCount(0);
});

test("the notifications button keeps the older ones, and Clear empties the list", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone has no app bar: the list is in Settings.");
  await signIn(page);
  await leave(page, "First thing done");
  await leave(page, "Second thing done", { link: "/calendar" });
  await expect(cards(page)).toHaveCount(2);
  const bell = page.getByTestId("notifications-button");
  await expect(bell).toHaveAccessibleName("Notifications, 2 new");
  // Close one card: it is still in the list.
  await cards(page)
    .filter({ hasText: "First thing done" })
    .getByRole("button", { name: "Close this notification" })
    .click();
  await expect(cards(page)).toHaveCount(1);
  await expect(bell).toHaveAccessibleName("Notifications, 1 new");
  await bell.click();
  const rows = page.getByTestId("notification-row");
  await expect(rows).toHaveCount(2);
  // Newest first.
  await expect(rows.first()).toContainText("Second thing done");
  await expect(rows.nth(1)).toContainText("First thing done");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId("notification-list")).toContainText("Nothing here");
  await expect(cards(page)).toHaveCount(0);
  await expect(bell).toHaveAccessibleName("Notifications");
});

test("a notification's link opens that page and closes its card", async ({ page }) => {
  await signIn(page);
  await leave(page, "Your exam dates are in", { link: "/calendar" });
  await cards(page).first().getByRole("link", { name: "Open" }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(cards(page)).toHaveCount(0);
});

test("on a phone the list is on the Settings page", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone");
  await signIn(page);
  await leave(page, "Something was done");
  await cards(page).first().getByRole("button", { name: "Close this notification" }).click();
  await openSettings(page);
  const list = page.getByTestId("notification-list");
  await expect(list.getByTestId("notification-row")).toHaveCount(1);
  await list.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(list.getByTestId("notification-row")).toHaveCount(0);
});

test("each notification in the list is a card with an X that removes just that one", async ({
  page,
}) => {
  await signIn(page);
  await leave(page, "First thing done");
  await leave(page, "Second thing done");
  await openSettings(page);
  const list = page.getByTestId("notification-list");
  const rows = list.getByTestId("notification-row");
  await expect(rows).toHaveCount(2);
  await rows
    .filter({ hasText: "First thing done" })
    .getByRole("button", { name: "Remove this notification" })
    .click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Second thing done");
  // It is gone from the corner too, and the other one is untouched.
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Second thing done");
});

test("on Settings the right sidebar lists the page's sections, and closes like the details sidebar", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "computer", "The right sidebar is on the computer layout.");
  await signIn(page);
  await openSettings(page);
  const contents = page.getByTestId("settings-contents");
  await expect(contents).toBeVisible();
  // It is the app's right sidebar: against the window's right edge, as tall as the page area.
  const box = await contents.boundingBox();
  const size = page.viewportSize();
  if (!box || !size) throw new Error("no sidebar");
  expect(Math.abs(box.x + box.width - size.width)).toBeLessThanOrEqual(1);
  expect(box.height).toBeGreaterThan(size.height * 0.7);
  await expect(contents.getByRole("link", { name: "Appearance" })).toHaveAttribute(
    "aria-current",
    "location",
  );
  // A title takes her to its card.
  const apiKeys = page.getByRole("heading", { level: 2, name: "API keys" });
  await expect(apiKeys).not.toBeInViewport();
  await contents.getByRole("link", { name: "API keys" }).click();
  await expect(apiKeys).toBeInViewport();
  // The header's button closes it; it stays closed after a reload, and the same button brings it back.
  await page.getByRole("button", { name: "Hide sections panel" }).click();
  await expect(contents).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(contents).toHaveCount(0);
  await page.getByRole("button", { name: "Show sections panel" }).click();
  await expect(contents).toBeVisible();
});

test("with a time chosen in Settings, a new card closes by itself and stays in the list", async ({
  page,
}) => {
  await signIn(page);
  await openSettings(page);
  const setting = page.getByTestId("notification-timeout");
  // Never, until she picks a time.
  await expect(setting).toContainText("Never: a new notification stays in the corner");
  await setting.getByRole("radio", { name: "5 s" }).click();
  await expect(setting).toContainText("After 5 s on screen");
  await leave(page, "Closes by itself");
  await expect(cards(page)).toHaveCount(1);
  await page.waitForTimeout(3_000);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toHaveCount(0, { timeout: 5_000 });
  // Closed, not removed.
  await expect(page.getByTestId("notification-row")).toHaveCount(1);
  await expect(page.getByTestId("notification-row").first()).toHaveAttribute("data-new", "false");
});
