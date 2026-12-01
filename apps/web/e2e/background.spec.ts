import { expect, test } from "@playwright/test";
import { openSettings, signIn } from "./helpers";

/**
 * Settings, Background (features/settings/BackgroundCard.tsx): her own photos behind the pages, up to 50,
 * taking turns in a shuffled order as often as she chooses. The mock keeps no bytes, so this checks the
 * card and the layers behind the page, not the pictures themselves.
 */

/** A real one-pixel PNG, so the browser can read and shrink it before sending, as it does any photo. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

test("adds two photos at once, removes one, and sets how often they change", async ({ page }) => {
  await signIn(page);
  // No photos: the dotted grid, and nothing behind the page.
  await expect(page.locator("#main")).toHaveClass(/dot-grid/);
  await expect(page.getByTestId("background-layers")).toHaveCount(0);

  await openSettings(page);
  const card = page.getByTestId("background-card");
  await expect(card.getByTestId("background-count")).toHaveText("0 of 50");
  await expect(card.getByText("Using the dotted background.")).toBeVisible();

  // Two at once, from one pick.
  await card.getByTestId("background-input").setInputFiles([
    { name: "beach.png", mimeType: "image/png", buffer: PIXEL },
    { name: "mountains.png", mimeType: "image/png", buffer: PIXEL },
  ]);
  const photos = card.getByRole("list", { name: "Your photos" }).getByRole("listitem");
  await expect(photos).toHaveCount(2);
  await expect(card.getByTestId("background-count")).toHaveText("2 of 50");
  await expect(page.getByText("2 photos added.")).toBeVisible();
  // The page area now shows her photos from behind instead of the dots.
  await expect(page.getByTestId("background-layers")).toHaveCount(1);
  await expect(page.locator("#main")).not.toHaveClass(/dot-grid/);

  // How often they change: five minutes until she picks another.
  const interval = card.getByTestId("background-interval");
  await expect(interval.getByRole("radio", { name: "5 min", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await interval.getByRole("radio", { name: "30 s", exact: true }).click();
  await expect(interval.getByRole("radio", { name: "30 s", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(interval).toContainText("A new photo after 30 s on screen");
  await interval.getByRole("radio", { name: "Each time I open the app", exact: true }).click();
  await expect(interval).toContainText("A new photo each time you open the app.");
  // Saved on her account: asking the server again gives the same choice.
  const saved = await page.evaluate(async () => {
    const res = await fetch("/api/me/preferences");
    return ((await res.json()) as { preferences: { backgroundInterval: string } }).preferences
      .backgroundInterval;
  });
  expect(saved).toBe("open");

  // Remove one: the other stays.
  await card.getByRole("button", { name: "Remove photo 2" }).click();
  await expect(photos).toHaveCount(1);
  await expect(card.getByTestId("background-count")).toHaveText("1 of 50");
  await expect(interval).toContainText("Add another photo and they take turns.");
  await expect(page.getByTestId("background-layers")).toHaveCount(1);

  // Remove all asks first; Cancel keeps them.
  await card.getByRole("button", { name: "Remove all" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Remove all your photos?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(photos).toHaveCount(1);
  await card.getByRole("button", { name: "Remove all" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove all" }).click();
  await expect(card.getByTestId("background-count")).toHaveText("0 of 50");
  await expect(page.getByTestId("background-layers")).toHaveCount(0);
  await expect(page.locator("#main")).toHaveClass(/dot-grid/);
});

test("with two photos the background changes to the other one after the chosen time", async ({
  page,
}) => {
  // The mock keeps no bytes: serve every photo's address as a real picture, so it can load and fade in.
  await page.route("**/api/me/backgrounds/bgp_*", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: PIXEL }),
  );
  await page.clock.install();
  await signIn(page);
  await openSettings(page);
  const card = page.getByTestId("background-card");
  await card.getByTestId("background-input").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PIXEL },
    { name: "b.png", mimeType: "image/png", buffer: PIXEL },
  ]);
  await expect(card.getByTestId("background-count")).toHaveText("2 of 50");
  const thirty = card
    .getByTestId("background-interval")
    .getByRole("radio", { name: "30 s", exact: true });
  await thirty.click();
  // The timer starts with the render that shows the choice.
  await expect(thirty).toHaveAttribute("aria-checked", "true");

  const layers = page.getByTestId("background-layers");
  await expect(layers).toHaveAttribute("data-photo", /^bgp_/);
  const first = await layers.getAttribute("data-photo");
  // Not before the time is up.
  await page.clock.fastForward(20_000);
  await expect(layers).toHaveAttribute("data-photo", first ?? "");
  // Then the other photo, never the same one again.
  await page.clock.fastForward(11_000);
  await expect(layers).not.toHaveAttribute("data-photo", first ?? "");
  await expect(layers).toHaveAttribute("data-photo", /^bgp_/);
  // Once it has faded in, only the photo on screen is kept.
  await page.clock.fastForward(2_000);
  await expect(layers.locator(".own-background-layer")).toHaveCount(1);
});
