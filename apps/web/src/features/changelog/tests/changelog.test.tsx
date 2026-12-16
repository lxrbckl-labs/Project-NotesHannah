import { RELEASES } from "@notes/schema";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION } from "../../../lib/version";
import { ChangelogButton, SEEN_VERSION_KEY, UpdateNotice, WhatsNew } from "../Changelog";

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const answer = (body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("the update notice", () => {
  it("says nothing while the live version is the one this page runs", async () => {
    const fetched = answer({ ok: true, version: APP_VERSION, release: null });
    vi.stubGlobal("fetch", fetched);
    wrap(<UpdateNotice />);
    await waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(screen.queryByTestId("update-notice")).toBeNull();
  });

  it("offers a refresh and shows what changed when another version is live", async () => {
    const release = {
      version: "99.0.0",
      date: "2030-01-02",
      title: "A big one",
      changes: ["Something she can now do."],
    };
    vi.stubGlobal("fetch", answer({ ok: true, version: "99.0.0", release }));
    wrap(<UpdateNotice />);
    const notice = await screen.findByTestId("update-notice");
    expect(notice.textContent).toContain("version 99.0.0");
    expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();
    screen.getByRole("button", { name: "What changed" }).click();
    expect((await screen.findByTestId("whats-new")).textContent).toContain(
      "Something she can now do.",
    );
  });

  it("can be put away, and stays quiet when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", answer({ ok: true, version: "99.0.0", release: null }));
    wrap(<UpdateNotice />);
    await screen.findByTestId("update-notice");
    // No notes for that version: no "What changed" button.
    expect(screen.queryByRole("button", { name: "What changed" })).toBeNull();
    screen.getByRole("button", { name: "Not now" }).click();
    await waitFor(() => expect(screen.queryByTestId("update-notice")).toBeNull());

    cleanup();
    const failing = vi.fn(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", failing);
    wrap(<UpdateNotice />);
    await waitFor(() => expect(failing).toHaveBeenCalled());
    expect(screen.queryByTestId("update-notice")).toBeNull();
  });
});

describe("What's new", () => {
  it("is not shown to a browser that has never opened the app", () => {
    wrap(<WhatsNew />);
    expect(screen.queryByTestId("whats-new")).toBeNull();
    expect(localStorage.getItem(SEEN_VERSION_KEY)).toBe(APP_VERSION);
  });

  it("is not shown again on the version already seen", () => {
    localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION);
    wrap(<WhatsNew />);
    expect(screen.queryByTestId("whats-new")).toBeNull();
  });

  it("is shown once after an update, when this version has notes", async () => {
    localStorage.setItem(SEEN_VERSION_KEY, "0.0.1");
    wrap(<WhatsNew />);
    const has = RELEASES.some((r) => r.version === APP_VERSION);
    if (has) {
      expect((await screen.findByTestId("whats-new")).textContent).toContain(APP_VERSION);
      screen.getByRole("button", { name: "Got it" }).click();
      await waitFor(() => expect(screen.queryByTestId("whats-new")).toBeNull());
    } else {
      expect(screen.queryByTestId("whats-new")).toBeNull();
    }
    expect(localStorage.getItem(SEEN_VERSION_KEY)).toBe(APP_VERSION);
  });
});

describe("the changelog button", () => {
  it("opens the list of updates up to this version, newest first", async () => {
    wrap(<ChangelogButton />);
    screen.getByRole("button", { name: "Changelog" }).click();
    const list = await screen.findByTestId("changelog");
    const shown = [...list.querySelectorAll("[data-testid=release]")].map((el) =>
      el.getAttribute("data-version"),
    );
    expect(shown.length).toBeGreaterThan(0);
    expect(shown[0]).toBe(APP_VERSION);
    // A version newer than this build is never listed.
    expect(shown).not.toContain("99.0.0");
  });
});
