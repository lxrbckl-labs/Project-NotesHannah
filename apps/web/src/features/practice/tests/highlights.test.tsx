import { readFileSync } from "node:fs";
import { COLOR_TOKENS } from "@notes/schema";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addMark,
  addSpan,
  countMarks,
  dropMarks,
  intersectSpans,
  isCovered,
  KEEP_MS,
  KEEP_SESSIONS,
  loadMarks,
  markState,
  pruneMarks,
  rangeFor,
  regionKey,
  regionsIn,
  removeMark,
  removeSpan,
  saveMarks,
  selectionSpans,
} from "../lib/highlights";
import { Player } from "../screens/Player";
import type { AnswerKey } from "../store/key";
import { canHighlight } from "../ui/Highlights";
import { newStore } from "./fixtures";

describe("spans", () => {
  test("adding joins overlapping and touching spans and keeps them in order", () => {
    expect(addSpan([], [3, 6])).toEqual([[3, 6]]);
    expect(addSpan([[10, 12]], [3, 6])).toEqual([
      [3, 6],
      [10, 12],
    ]);
    expect(
      addSpan(
        [
          [0, 4],
          [8, 10],
        ],
        [4, 8],
      ),
    ).toEqual([[0, 10]]);
    expect(addSpan([[2, 9]], [3, 4])).toEqual([[2, 9]]);
    expect(addSpan([[2, 9]], [5, 5])).toEqual([[2, 9]]);
  });

  test("removing cuts spans, splitting one cut in the middle", () => {
    expect(removeSpan([[0, 10]], [3, 6])).toEqual([
      [0, 3],
      [6, 10],
    ]);
    expect(removeSpan([[0, 10]], [0, 10])).toEqual([]);
    expect(
      removeSpan(
        [
          [0, 4],
          [6, 9],
        ],
        [2, 7],
      ),
    ).toEqual([
      [0, 2],
      [7, 9],
    ]);
    expect(removeSpan([[0, 4]], [6, 9])).toEqual([[0, 4]]);
  });

  test("covered only when every character is already highlighted", () => {
    expect(isCovered([[0, 10]], [2, 5])).toBe(true);
    expect(isCovered([[0, 10]], [8, 12])).toBe(false);
    expect(
      isCovered(
        [
          [0, 4],
          [4, 8],
        ].map((s) => s as [number, number]),
        [5, 7],
      ),
    ).toBe(true);
    expect(isCovered([], [0, 1])).toBe(false);
    expect(
      countMarks({
        prompt: { "highlight:yellow": [[0, 1]], bold: [[0, 3]] },
        "option:1": { strike: [[2, 3]] },
      }),
    ).toBe(3);
    expect(countMarks(undefined)).toBe(0);
  });

  test("the overlap of two lists", () => {
    expect(
      intersectSpans(
        [
          [0, 5],
          [8, 12],
        ],
        [[3, 10]],
      ),
    ).toEqual([
      [3, 5],
      [8, 10],
    ]);
    expect(intersectSpans([[0, 2]], [[2, 4]])).toEqual([]);
  });
});

describe("marks of different kinds", () => {
  const p = (key: string, a: number, b: number) => ({ key, span: [a, b] as const });

  test("kinds overlap freely; one kind joins up", () => {
    let q = addMark(undefined, [p("prompt", 0, 10)], "highlight");
    q = addMark(q, [p("prompt", 2, 6)], "bold");
    q = addMark(q, [p("prompt", 5, 8)], "bold");
    q = addMark(q, [p("prompt", 3, 4)], "strike");
    expect(q).toEqual({
      prompt: { "highlight:yellow": [[0, 10]], bold: [[2, 8]], strike: [[3, 4]] },
    });
    expect(countMarks(q)).toBe(3);
  });

  test("a new highlight colour replaces the old one under it only", () => {
    let q = addMark(undefined, [p("prompt", 0, 10)], "highlight", "yellow");
    q = addMark(q, [p("prompt", 3, 6)], "highlight", "green");
    expect(q.prompt).toEqual({
      "highlight:yellow": [
        [0, 3],
        [6, 10],
      ],
      "highlight:green": [[3, 6]],
    });
    expect(markState(q, [p("prompt", 3, 6)]).highlight).toBe("green");
    // Across two colours there is no one colour to show as chosen.
    expect(markState(q, [p("prompt", 2, 6)]).highlight).toBeNull();
  });

  test("removing takes one kind off, every colour of highlight, or everything", () => {
    let q = addMark(undefined, [p("prompt", 0, 4)], "highlight", "blue");
    q = addMark(q, [p("prompt", 4, 8)], "highlight", "pink");
    q = addMark(q, [p("prompt", 0, 8)], "underline");
    q = addMark(q, [p("option:1", 0, 3)], "strike");
    const noHighlight = removeMark(q, [p("prompt", 0, 8)], "highlight");
    expect(noHighlight.prompt).toEqual({ underline: [[0, 8]] });
    const partly = removeMark(q, [p("prompt", 2, 6)], "underline");
    expect(partly.prompt?.underline).toEqual([
      [0, 2],
      [6, 8],
    ]);
    const cleared = removeMark(q, [p("prompt", 0, 8), p("option:1", 0, 3)], "all");
    expect(cleared).toEqual({});
  });

  test("the state across a selection: pressed only when every piece has it", () => {
    let q = addMark(undefined, [p("prompt", 0, 10), p("option:0", 0, 4)], "bold");
    q = addMark(q, [p("prompt", 0, 10)], "strike");
    const both = [p("prompt", 2, 5), p("option:0", 0, 4)];
    expect(markState(q, both)).toMatchObject({
      bold: true,
      strike: false,
      underline: false,
      any: true,
    });
    expect(markState(q, [p("option:1", 0, 2)])).toMatchObject({ bold: false, any: false });
    expect(markState(q, [])).toMatchObject({ bold: false, highlight: null, any: false });
  });

  test("practice.css paints every colour of the study guide's highlighter, and the other kinds", () => {
    const css = readFileSync(`${process.cwd()}/src/features/practice/practice.css`, "utf8");
    for (const c of COLOR_TOKENS) {
      expect(css).toMatch(
        new RegExp(`::highlight\\(pr-hl-${c}\\) \\{\\s*background-color: var\\(--hue-${c}-mark\\)`),
      );
    }
    expect(css).toMatch(/::highlight\(pr-bold\) \{[^}]*-webkit-text-stroke-width/);
    expect(css).toMatch(/::highlight\(pr-underline-strike\) \{[^}]*underline line-through/);
  });
});

describe("the saved copy", () => {
  beforeEach(() => localStorage.clear());

  test("saves and loads a session, and drops it when the session is done", () => {
    const marks = {
      "0:q1": { prompt: { "highlight:green": [[1, 4] as const], bold: [[0, 6] as const] } },
    };
    saveMarks(localStorage, "s1", marks, 1000);
    expect(loadMarks(localStorage, "s1")).toEqual({
      "0:q1": { prompt: { "highlight:green": [[1, 4]], bold: [[0, 6]] } },
    });
    expect(loadMarks(localStorage, "other")).toEqual({});
    dropMarks(localStorage, "s1");
    expect(loadMarks(localStorage, "s1")).toEqual({});
  });

  test("an empty session is removed rather than saved", () => {
    saveMarks(localStorage, "s1", { "0:q1": { prompt: { bold: [[1, 4]] } } }, 1000);
    saveMarks(localStorage, "s1", { "0:q1": {} }, 2000);
    expect(localStorage.getItem("pr-highlights:s1")).toBeNull();
  });

  test("highlights saved by the first version (no kind) load as yellow highlights", () => {
    localStorage.setItem(
      "pr-highlights:s1",
      JSON.stringify({ at: 5, questions: { "0:q1": { prompt: [[1, 4]], "option:2": [[0, 3]] } } }),
    );
    expect(loadMarks(localStorage, "s1")).toEqual({
      "0:q1": {
        prompt: { "highlight:yellow": [[1, 4]] },
        "option:2": { "highlight:yellow": [[0, 3]] },
      },
    });
  });

  test("anything not in the saved shape is dropped", () => {
    localStorage.setItem(
      "pr-highlights:s1",
      JSON.stringify({
        at: 5,
        questions: {
          a: {
            prompt: {
              bold: [[1, 4], [5, 2], "x", [-1, 3]],
              italic: [[0, 2]],
              "highlight:mauve": [[0, 1]],
            },
            bad: 3,
          },
          b: null,
        },
      }),
    );
    expect(loadMarks(localStorage, "s1")).toEqual({ a: { prompt: { bold: [[1, 4]] } } });
    localStorage.setItem("pr-highlights:s2", "{not json");
    expect(loadMarks(localStorage, "s2")).toEqual({});
  });

  test("old sessions are pruned, by age and by count", () => {
    const now = KEEP_MS * 10;
    const one = { q: { prompt: { "highlight:yellow": [[0, 1] as const] } } };
    saveMarks(localStorage, "stale", one, now - KEEP_MS - 1);
    for (let i = 0; i < KEEP_SESSIONS + 2; i++) saveMarks(localStorage, `s${i}`, one, now - i);
    localStorage.setItem("notes-focus-aids", "{}");
    pruneMarks(localStorage, now);
    expect(loadMarks(localStorage, "stale")).toEqual({});
    expect(loadMarks(localStorage, "s0")).toEqual(one);
    expect(loadMarks(localStorage, `s${KEEP_SESSIONS - 1}`)).toEqual(one);
    expect(loadMarks(localStorage, `s${KEEP_SESSIONS}`)).toEqual({});
    // Other keys are left alone.
    expect(localStorage.getItem("notes-focus-aids")).toBe("{}");
  });
});

describe("offsets on the page", () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement("div");
    // A calculation prompt draws its numbers as chips: nested elements inside the region.
    root.innerHTML = `
      <div data-hl="prompt"><p>Heparin <span class="chip">25,000</span> units in <span>250</span> mL.</p><p>What rate?</p></div>
      <label><input type="radio"><span data-hl="option:0">Ten mL per hour</span></label>
      <div data-hl-scope="part1"><div data-hl="prompt">Second part</div></div>`;
    document.body.append(root);
  });
  afterEach(() => root.remove());

  const prompt = () => root.querySelector('[data-hl="prompt"]') as HTMLElement;

  test("regions are named, with the scope of a case part in front", () => {
    expect([...regionsIn(root).keys()]).toEqual(["prompt", "option:0", "part1/prompt"]);
    expect(regionKey(root.querySelector("[data-hl-scope] [data-hl]") as Element)).toBe(
      "part1/prompt",
    );
  });

  test("a selection across the chips becomes offsets, and the offsets come back as the same words", () => {
    const chip = root.querySelector(".chip") as HTMLElement;
    const after = chip.nextSibling as Text; // " units in "
    const range = document.createRange();
    range.setStart(chip.firstChild as Text, 0);
    range.setEnd(after, 6);
    expect(range.toString()).toBe("25,000 units");
    const spans = selectionSpans(root, range);
    expect(spans).toEqual([{ key: "prompt", span: [8, 20] }]);
    expect(rangeFor(prompt(), spans[0]?.span as [number, number])?.toString()).toBe("25,000 units");
  });

  test("a selection over two regions is split, and spaces at the ends are left out", () => {
    const range = document.createRange();
    range.setStart(prompt().lastChild?.firstChild as Text, 5); // "What rate?" from "rate?"
    range.setEnd(root.querySelector('[data-hl="option:0"]')?.firstChild as Text, 3);
    const spans = selectionSpans(root, range);
    const text = prompt().textContent ?? "";
    expect(spans).toEqual([
      { key: "prompt", span: [text.length - 5, text.length] },
      { key: "option:0", span: [0, 3] },
    ]);
  });

  test("offsets past the end of shorter text give no range", () => {
    expect(rangeFor(prompt(), [0, 9999])).toBeNull();
    expect(rangeFor(prompt(), [0, 7])?.toString()).toBe("Heparin");
  });
});

describe("in the player", () => {
  test("jsdom has no Custom Highlight API, so the highlighter stays away", () => {
    expect(canHighlight()).toBe(false);
  });

  describe("with the Custom Highlight API", () => {
    const highlights = new Map<string, Set<Range>>();
    beforeEach(() => {
      localStorage.clear();
      highlights.clear();
      vi.stubGlobal("Highlight", class extends Set<Range> {});
      const css = Object.create((globalThis as { CSS?: object }).CSS ?? null) as object;
      vi.stubGlobal("CSS", Object.assign(css, { highlights }));
    });
    afterEach(() => vi.unstubAllGlobals());

    async function setup(length = 2) {
      const store = newStore();
      const s = await store.startSession({
        scope: { kind: "all" },
        formats: ["multiple_choice"],
        length,
      });
      const props = { onExit: vi.fn(), onFinished: vi.fn() };
      return { store, s, props };
    }

    function select(el: Node, start: number, end: number) {
      const range = document.createRange();
      range.setStart(el, start);
      range.setEnd(el, end);
      const sel = window.getSelection() as Selection;
      sel.removeAllRanges();
      sel.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    }

    const promptText = () =>
      screen.getByTestId("player").querySelector('[data-hl="prompt"]')?.querySelector("p")
        ?.firstChild as Text;

    const layer = (name: string) => highlights.get(name)?.size ?? 0;

    test("the bubble: marks, pressed state, colours, keys; kept on moving on and back and on reload", async () => {
      const user = userEvent.setup();
      const { store, s, props } = await setup(2);
      const view = render(<Player store={store} sessionId={s.id} {...props} />);
      await screen.findByTestId("position");
      expect(canHighlight()).toBe(true);

      select(promptText(), 0, 4);
      const bar = await screen.findByTestId("mark-toolbar");
      expect(bar).toHaveAttribute("role", "toolbar");
      expect(screen.getByTestId("mark-remove")).toBeDisabled();

      // Bold: on, shown pressed, and off again on a second press.
      await user.click(screen.getByTestId("mark-bold"));
      await waitFor(() => expect(layer("pr-bold")).toBe(1));
      expect(screen.getByTestId("mark-bold")).toHaveAttribute("aria-pressed", "true");
      await user.click(screen.getByTestId("mark-bold"));
      await waitFor(() => expect(layer("pr-bold")).toBe(0));
      expect(screen.getByTestId("mark-bold")).toHaveAttribute("aria-pressed", "false");

      // Underline and strikethrough together: each layer, plus the layer that draws both lines.
      await user.click(screen.getByTestId("mark-underline"));
      await user.click(screen.getByTestId("mark-strike"));
      await waitFor(() => expect(layer("pr-underline-strike")).toBe(1));
      expect(layer("pr-underline")).toBe(1);
      expect(layer("pr-strike")).toBe(1);

      // The study guide's keys work while the words are selected: Ctrl+B is bold, not "Go back".
      fireEvent.keyDown(window, { key: "b", ctrlKey: true });
      await waitFor(() => expect(layer("pr-bold")).toBe(1));

      // A highlight colour from the study guide's picker; picking lets go of the selection.
      await user.click(screen.getByRole("button", { name: "Highlight color" }));
      await user.click(await screen.findByRole("button", { name: "Green highlight" }));
      await waitFor(() => expect(layer("pr-hl-green")).toBe(1));
      expect([...(highlights.get("pr-hl-green") ?? [])][0]?.toString()).toBe(
        promptText().data.slice(0, 4),
      );
      await waitFor(() => expect(screen.queryByTestId("mark-toolbar")).toBeNull());
      expect(screen.getByTestId("highlight-clear")).toHaveTextContent("Clear marks");
      expect(localStorage.getItem("pr-highlight-color")).toBe("green");

      // Selecting the words again shows what they carry; Remove marks takes it all off.
      select(promptText(), 0, 4);
      await screen.findByTestId("mark-toolbar");
      expect(screen.getByTestId("mark-bold")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("mark-remove")).toBeEnabled();
      await user.click(screen.getByTestId("mark-remove"));
      await waitFor(() => expect(layer("pr-bold") + layer("pr-hl-green")).toBe(0));
      expect(screen.queryByTestId("highlight-clear")).toBeNull();

      // Ctrl+Shift+H highlights in the last colour used.
      select(promptText(), 0, 4);
      await screen.findByTestId("mark-toolbar");
      fireEvent.keyDown(window, { key: "H", ctrlKey: true, shiftKey: true });
      await waitFor(() => expect(layer("pr-hl-green")).toBe(1));

      // Skip: the next question has none; answer it, and the skipped one comes back with its marks.
      await user.click(screen.getByTestId("skip"));
      await screen.findByText("Question 2 of 2");
      expect(screen.queryByTestId("highlight-clear")).toBeNull();
      await waitFor(() => expect(layer("pr-hl-green")).toBe(0));
      const key = store.debugKey(s.id, 1) as Extract<AnswerKey, { type: "multiple_choice" }>;
      await user.click(screen.getByRole("radio", { name: key.correct }));
      await user.click(screen.getByTestId("submit"));
      await user.click(await screen.findByTestId("next"));
      await screen.findByText("Question 1 of 2");
      expect(await screen.findByTestId("highlight-clear")).toBeInTheDocument();
      await waitFor(() => expect(layer("pr-hl-green")).toBe(1));

      // A reload in the middle of the session keeps them.
      view.unmount();
      render(<Player store={store} sessionId={s.id} {...props} />);
      await screen.findByText("Question 1 of 2");
      expect(await screen.findByTestId("highlight-clear")).toBeInTheDocument();

      await user.click(screen.getByTestId("highlight-clear"));
      expect(screen.queryByTestId("highlight-clear")).toBeNull();
      await waitFor(() => expect(layer("pr-hl-green")).toBe(0));
      expect(localStorage.getItem(`pr-highlights:${s.id}`)).toBeNull();
    });

    test("finishing the session forgets its marks", async () => {
      const user = userEvent.setup();
      const { store, s, props } = await setup(1);
      render(<Player store={store} sessionId={s.id} {...props} />);
      await screen.findByTestId("position");
      select(promptText(), 0, 4);
      await user.click(await screen.findByTestId("mark-strike"));
      await waitFor(() => expect(localStorage.getItem(`pr-highlights:${s.id}`)).not.toBeNull());
      act(() => window.getSelection()?.removeAllRanges());
      const key = store.debugKey(s.id, 0) as Extract<AnswerKey, { type: "multiple_choice" }>;
      await user.click(screen.getByRole("radio", { name: key.correct }));
      await user.click(screen.getByTestId("submit"));
      await user.click(await screen.findByTestId("next"));
      await waitFor(() => expect(props.onFinished).toHaveBeenCalledTimes(1));
      expect(localStorage.getItem(`pr-highlights:${s.id}`)).toBeNull();
    });

    test("dragging to select words in an option does not pick it; a plain click still does", async () => {
      const { store, s, props } = await setup(1);
      render(<Player store={store} sessionId={s.id} {...props} />);
      await screen.findByTestId("position");
      const words = screen
        .getByTestId("player")
        .querySelector('[data-hl="option:0"]') as HTMLElement;
      const label = words.closest("label") as HTMLLabelElement;
      const radio = label.querySelector("input") as HTMLInputElement;

      fireEvent.pointerDown(words, { clientX: 10, clientY: 10 });
      select(words.firstChild as Text, 0, 3);
      fireEvent.click(words, { clientX: 60, clientY: 10 });
      expect(radio.checked).toBe(false);

      act(() => window.getSelection()?.removeAllRanges());
      fireEvent.pointerDown(words, { clientX: 10, clientY: 10 });
      fireEvent.click(words, { clientX: 10, clientY: 10 });
      expect(radio.checked).toBe(true);
    });
  });
});
