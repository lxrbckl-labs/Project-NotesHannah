import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { Notebook } from "../screens/Notebook";
import { Player } from "../screens/Player";
import type { AnswerKey } from "../store/key";
import type { QuestionType } from "../types";
import { newStore } from "./fixtures";

function setup(formats: QuestionType[], length = 1) {
  const store = newStore();
  const props = { onExit: vi.fn(), onFinished: vi.fn(), onOpenSource: vi.fn() };
  return {
    store,
    props,
    start: () => store.startSession({ scope: { kind: "all" }, formats, length }),
  };
}

test("Give up shows the right answer without any input, and counts as missed", async () => {
  const user = userEvent.setup();
  const { store, props, start } = setup(["multiple_choice"]);
  const s = await start();
  render(<Player store={store} sessionId={s.id} {...props} />);
  await screen.findByTestId("position");
  // Nothing chosen: Check answer is off, Give up is not.
  expect(screen.getByTestId("submit")).toBeDisabled();
  await user.click(screen.getByTestId("give-up"));
  const feedback = await screen.findByTestId("feedback");
  expect(feedback).toHaveAttribute("data-correct", "false");
  expect(screen.getByTestId("verdict")).toHaveTextContent("You gave up");
  expect(screen.getByTestId("announcer")).toHaveTextContent(/You gave up. Correct answer:/);
  // The correct option is marked, and none is marked as her answer.
  const key = store.debugKey(s.id, 0) as Extract<AnswerKey, { type: "multiple_choice" }>;
  for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
  const marked = document.querySelectorAll('[data-testid="player"] label[data-state="correct"]');
  expect(marked).toHaveLength(1);
  expect(marked[0]).toHaveTextContent(key.correct);
  expect(document.querySelector('label[data-state="wrong"]')).toBeNull();
  expect(screen.queryByTestId("give-up")).toBeNull();
  expect(screen.getByTestId("notebook-note")).toHaveTextContent(/notebook/i);
  // The notebook has it now.
  expect((await store.listNotebook()).map((i) => i.entry.questionId)).toEqual([
    screen.getByTestId("player").dataset.questionId,
  ]);
  await user.click(screen.getByRole("button", { name: "See results" }));
  await waitFor(() => expect(props.onFinished).toHaveBeenCalledTimes(1));
  const results = props.onFinished.mock.calls[0]?.[0];
  expect(results.items[0].answer).toBeNull();
  expect(results.items[0].outcome.result.correct).toBe(false);
});

test("Give up works for typed answers too: the blanks show the accepted words", async () => {
  const user = userEvent.setup();
  const { store, props, start } = setup(["fill_blank"]);
  const s = await start();
  render(<Player store={store} sessionId={s.id} {...props} />);
  await screen.findByTestId("position");
  await user.type(screen.getByTestId("blank-1"), "something");
  await user.click(screen.getByTestId("give-up"));
  await screen.findByTestId("feedback");
  // What she had started is cleared: only the correct answers show.
  expect(screen.getByTestId("blank-1")).toHaveValue("");
  expect(screen.getByTestId("blank-1")).toHaveAttribute("data-feedback", "incorrect");
});

test("flashcards and free responses have no Give up (they have their own reveal)", async () => {
  for (const type of ["flashcard", "free_response"] as const) {
    const { store, props, start } = setup([type]);
    const s = await start();
    const { unmount } = render(<Player store={store} sessionId={s.id} {...props} />);
    await screen.findByTestId("position");
    expect(screen.queryByTestId("give-up")).toBeNull();
    expect(screen.getByTestId("skip")).toBeInTheDocument();
    unmount();
  }
});

test("the Save toggle saves and unsaves the question, before and after answering", async () => {
  const user = userEvent.setup();
  const { store, props, start } = setup(["multiple_choice"], 2);
  const s = await start();
  render(<Player store={store} sessionId={s.id} {...props} />);
  await screen.findByTestId("position");
  const id = screen.getByTestId("player").dataset.questionId as string;
  const toggle = screen.getByTestId("save-question");
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(toggle).toHaveTextContent("Save");
  expect(toggle).toHaveAttribute("data-tip");
  expect(toggle).not.toHaveAttribute("title");
  await user.click(toggle);
  await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "true"));
  expect(toggle).toHaveTextContent("Saved");
  expect((await store.listSaved()).map((i) => i.questionId)).toEqual([id]);
  // After answering it is still there, and still pressed.
  await user.click(screen.getByTestId("give-up"));
  await screen.findByTestId("feedback");
  expect(screen.getByTestId("save-question")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByTestId("save-question"));
  await waitFor(() =>
    expect(screen.getByTestId("save-question")).toHaveAttribute("aria-pressed", "false"),
  );
  expect(await store.listSaved()).toEqual([]);
});

test("a resumed session knows the question is saved", async () => {
  const { store, props, start } = setup(["multiple_choice"]);
  const s = await start();
  await store.setSaved(s.current?.questionId as string, true);
  render(<Player store={store} sessionId={s.id} {...props} />);
  await screen.findByTestId("position");
  expect(screen.getByTestId("save-question")).toHaveAttribute("aria-pressed", "true");
});

test("notebook: the Saved view lists saved questions, practices one or all, and removes", async () => {
  const user = userEvent.setup();
  const store = newStore();
  const [a, b] = store.bank.filter((q) => q.type === "multiple_choice");
  await store.setSaved(a?.id as string, true);
  await store.setSaved(b?.id as string, true);
  const onStarted = vi.fn();
  render(<Notebook store={store} onStarted={onStarted} />);
  // Missed is the first view, as before.
  expect(await screen.findByText("Your notebook is empty")).toBeInTheDocument();
  await user.click(screen.getByRole("radio", { name: "Saved" }));
  const rows = await screen.findAllByTestId("saved-row");
  expect(rows).toHaveLength(2);
  // Newest first.
  expect(rows[0]).toHaveTextContent(/Multiple choice/);
  await user.click(within(rows[0] as HTMLElement).getByTestId("practice-one"));
  await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1));
  expect(onStarted.mock.calls[0]?.[0]).toMatchObject({ total: 1, scopeLabel: "Saved questions" });
  expect(onStarted.mock.calls[0]?.[0].current.questionId).toBe(b?.id);
  await user.click(screen.getByTestId("practice-saved"));
  await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(2));
  expect(onStarted.mock.calls[1]?.[0].total).toBe(2);
  await user.click(within(rows[0] as HTMLElement).getByTestId("unsave"));
  await waitFor(() => expect(screen.getAllByTestId("saved-row")).toHaveLength(1));
  expect((await store.listSaved()).map((i) => i.questionId)).toEqual([a?.id]);
});

test("notebook: the Saved view says how to save one when it is empty", async () => {
  const user = userEvent.setup();
  render(<Notebook store={newStore()} onStarted={vi.fn()} />);
  await screen.findByText("Your notebook is empty");
  await user.click(screen.getByRole("radio", { name: "Saved" }));
  expect(await screen.findByText("Nothing saved yet")).toBeInTheDocument();
  expect(screen.getByText(/press Save above a question/)).toBeInTheDocument();
  expect(screen.queryByTestId("practice-saved")).toBeNull();
});
