import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { ExamPlanner } from "../../exams";
import { EXAM_STARS_KEY, FILTER_KEYS, starredFirst } from "../lib/favourites";
import { Start } from "../screens/Start";
import { NODE_L8 } from "../store/bank";
import { newStore } from "./fixtures";

// Stars of exams and the All or Favorites choice live in this browser; each test starts clean.
beforeEach(() => localStorage.clear());

const renderStart = (store = newStore("demo")) =>
  render(<Start store={store} onStarted={vi.fn()} onResume={vi.fn()} onOpenView={vi.fn()} />);

const rowLabels = () =>
  screen.getAllByTestId("scope-row").map((row) => within(row).getByRole("radio").closest("label"));

test("starredFirst keeps each group in its own order", () => {
  expect(starredFirst([1, 2, 3, 4, 5], (n) => n % 2 === 0)).toEqual([2, 4, 1, 3, 5]);
});

test("start: a star toggles, is the library's favorite, and moves its row to the top", async () => {
  const user = userEvent.setup();
  const store = newStore("demo");
  renderStart(store);
  const star = await screen.findByRole("button", {
    name: "Add Lecture 8: ACE inhibitors to favorites",
  });
  expect(star).toHaveAttribute("aria-pressed", "false");
  expect(rowLabels()[0]).not.toHaveTextContent("Lecture 8");

  await user.click(star);
  const on = screen.getByRole("button", {
    name: "Remove Lecture 8: ACE inhibitors from favorites",
  });
  expect(on).toHaveAttribute("aria-pressed", "true");
  expect(rowLabels()[0]).toHaveTextContent("Lecture 8");
  // Saved through the store, so the library shows the same star.
  await waitFor(async () => {
    const o = await store.getOverview();
    expect(o.scopes.find((s) => s.id === `node:${NODE_L8}`)?.favourite).toBe(true);
  });

  await user.click(on);
  expect(
    screen.getByRole("button", { name: "Add Lecture 8: ACE inhibitors to favorites" }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("start: only lectures, folders, courses and exams have a star", async () => {
  renderStart();
  await screen.findAllByTestId("scope-row");
  expect(screen.queryByRole("button", { name: /Everything to favorites/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Missed questions to favorites/ })).toBeNull();
  expect(
    screen.getByRole("button", { name: "Add Quiz 3: Beta-blockers to favorites" }),
  ).toBeInTheDocument();
});

test("start: a store that cannot star lectures still stars exams", async () => {
  const store = newStore("demo");
  const { setNodeFavourite: _, ...withoutStars } = store;
  renderStart(withoutStars as typeof store);
  await screen.findAllByTestId("scope-row");
  expect(screen.queryByRole("button", { name: /Lecture 8.*favorites/ })).toBeNull();
  expect(screen.getByRole("button", { name: /Midterm to favorites/ })).toBeInTheDocument();
});

test("start: Favorites shows only starred rows and is remembered", async () => {
  const user = userEvent.setup();
  renderStart();
  await user.click(await screen.findByRole("button", { name: /Add Midterm to favorites/ }));
  await user.click(screen.getByRole("radio", { name: "Favorites" }));
  expect(screen.getAllByTestId("scope-row")).toHaveLength(1);
  expect(rowLabels()[0]).toHaveTextContent("Midterm");
  // The only row on show is the one a session starts from.
  expect(screen.getByRole("radio", { name: /Midterm/ })).toBeChecked();
  expect(localStorage.getItem(FILTER_KEYS.start)).toBe("favorites");
  expect(JSON.parse(localStorage.getItem(EXAM_STARS_KEY) ?? "[]")).toHaveLength(1);
});

test("start: Favorites with nothing starred says how to star", async () => {
  localStorage.setItem(FILTER_KEYS.start, "favorites");
  renderStart();
  expect(await screen.findByTestId("no-favorites")).toHaveTextContent("Nothing starred yet");
  expect(screen.queryAllByTestId("scope-row")).toHaveLength(0);
  expect(screen.getByRole("radio", { name: "Favorites" })).toHaveAttribute("aria-checked", "true");
});

test("exams: a star puts the exam first; Favorites shows only starred; empty says so", async () => {
  const user = userEvent.setup();
  const store = newStore("demo");
  render(<ExamPlanner api={store} pickNodes={vi.fn()} onPractice={vi.fn()} />);
  const titles = () =>
    screen.getAllByTestId("exam-card").map((c) => within(c).getByRole("heading").textContent);
  expect(await screen.findAllByTestId("exam-card")).toHaveLength(2);
  expect(titles()).toEqual(["Quiz 3: Beta-blockers", "Midterm"]);

  await user.click(screen.getByRole("radio", { name: "Favorites" }));
  expect(screen.getByTestId("no-favorites")).toHaveTextContent("Nothing starred yet");
  expect(screen.queryAllByTestId("exam-card")).toHaveLength(0);

  await user.click(screen.getByRole("radio", { name: "All" }));
  const star = screen.getByRole("button", { name: "Add Midterm to favorites" });
  await user.click(star);
  expect(screen.getByRole("button", { name: "Remove Midterm from favorites" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(titles()).toEqual(["Midterm", "Quiz 3: Beta-blockers"]);

  await user.click(screen.getByRole("radio", { name: "Favorites" }));
  expect(titles()).toEqual(["Midterm"]);
  expect(localStorage.getItem(FILTER_KEYS.exams)).toBe("favorites");
});
