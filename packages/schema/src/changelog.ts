import { z } from "zod";

/**
 * The changelog: what changed in each published version, written for her, not for a programmer. One entry
 * per publish, newest first. The app shows it three ways (apps/web/src/features/changelog): the notice
 * that a new version is live, the "What's new" dialog after she refreshes, and the full list behind the
 * changelog button at the bottom of the sidebar. The server hands the entry of the version it runs to
 * pages still on an older one (GET /healthz).
 *
 * The rule: a publish adds its entry here before the version is bumped. packages/schema/test checks that
 * the version in package.json has one.
 */
export const Release = z.object({
  /** The version, as in package.json: "1.4.2". */
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  /** The day it was published, "2026-12-15". */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** One line that names the release. */
  title: z.string().min(1).max(120),
  /** What changed, one short plain sentence each. */
  changes: z.array(z.string().min(1).max(400)).min(1).max(30),
});
export type Release = z.infer<typeof Release>;

export const RELEASES: readonly Release[] = [
  {
    version: "1.4.1",
    date: "2026-12-17",
    title: "Practice questions inside a lecture open again",
    changes: [
      "Open on a practice question inside a lecture now shows that question, ready to answer. Before, the button did nothing. Back returns you to the lecture.",
      "A practice question found in search opens the same way.",
    ],
  },
  {
    version: "1.4.0",
    date: "2026-12-16",
    title: "A changelog, and a notice when the app is updated",
    changes: [
      "When a new version of the app goes live while you are working, a notice tells you and offers to refresh. It also shows what changed.",
      "After an update, a What's new window lists the changes once.",
      "The new changelog button at the bottom of the sidebar, beside the guide and settings, lists every update.",
      "You can turn on push notifications for updates in Settings, under Notifications.",
      "Settings opens with an On this page list at the right that marks the section you are reading.",
      "The calendar fills its page, with the same margin on every side.",
      "The small cards on the References page have the same space on every side of their text.",
      "Cancel is always at the left end of a row of buttons and Save at the right end.",
      "In a practice question, Copy puts the question, your answer and the explanation on the clipboard, ready to paste into Claude or ChatGPT.",
      "Give up, beside Skip, shows the answer to a question without you entering one. It counts as a missed question.",
      "Save keeps a question for later. Saved questions are in the Notebook, beside Missed.",
      "Buttons that said Try again now say Retry.",
      "Recently Opened on the Library page is now Recents, and the page no longer repeats its title.",
      "On the Library page, the new Term to open button picks one term to find open when the app loads, with the others closed.",
      "Clear all in notifications is now Clear.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-15",
    title: "Right sidebars on four pages, and marking up exam questions",
    changes: [
      "Requests, Concepts, References and Calendar each have a right sidebar that holds their buttons and filters.",
      "Concepts, References and Calendar have a solid bar across the top with their tabs and search.",
      "In a practice exam, select any text in a question to bold, underline, strike through or highlight it.",
      "The scratchpad on calculation questions is gone.",
      "The Read and Edit switch on a document grows and draws back smoothly.",
      "Pages no longer repeat their own name at the top when the sidebar already says where you are.",
    ],
  },
  {
    version: "1.2.1",
    date: "2026-12-13",
    title: "Tidier dialogs",
    changes: [
      "Every dialog has a line under its header.",
      "The exam form labels its notes box Content.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-13",
    title: "Flashcard sets",
    changes: [
      "Flashcards can be grouped into sets of your own.",
      "The sections of the left sidebar can be folded shut.",
    ],
  },
];

/** The entry for one version, if it has one. */
export function releaseFor(version: string): Release | null {
  return RELEASES.find((r) => r.version === version) ?? null;
}

/** -1, 0 or 1: whether version `a` is older than, the same as, or newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** The entries up to and including `version`, newest first: what a build of that version may show. */
export function releasesUpTo(version: string): Release[] {
  return RELEASES.filter((r) => compareVersions(r.version, version) <= 0);
}

/** What GET /healthz answers: the version that is running, and its changelog entry if it has one. */
export const Health = z.object({
  ok: z.literal(true),
  version: z.string(),
  release: Release.nullable().optional(),
});
export type Health = z.infer<typeof Health>;
