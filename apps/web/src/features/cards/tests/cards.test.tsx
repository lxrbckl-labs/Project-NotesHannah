import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { AddToSet } from "../AddToSet";
import { CardSets } from "../CardSets";
import { createMockCardSets } from "../mock";
import { parseCards } from "../parse";
import { SetPage } from "../SetPage";
import { Study } from "../Study";

const COURSE = "nod_course1";
const seeded = () =>
  createMockCardSets({
    sets: [
      {
        name: "Beta blockers",
        courseId: COURSE,
        cards: [
          { front: "Propranolol", back: "Non-selective" },
          { front: "Metoprolol", back: "Beta-1 selective", starred: true },
          { front: "Atenolol", back: "Beta-1 selective, renal", draft: true, by: "agent" },
        ],
      },
    ],
  });
const onlySet = async (api: ReturnType<typeof seeded>) => (await api.listSets())[0]?.id as string;

test("parse: a tab, a dash, a colon or an equals sign splits a line; the rest is reported", () => {
  const { cards, skipped } = parseCards(
    "Propranolol\tNon-selective\n- Metoprolol - Beta-1: selective\n2) Atenolol: renal\nDigoxin = Na/K ATPase\n\nno separator\n: nothing before",
  );
  expect(cards).toEqual([
    { front: "Propranolol", back: "Non-selective" },
    { front: "Metoprolol", back: "Beta-1: selective" },
    { front: "Atenolol", back: "renal" },
    { front: "Digoxin", back: "Na/K ATPase" },
  ]);
  expect(skipped).toEqual(["no separator", ": nothing before"]);
});

test("sets: a grid by course, search, and a new set opens at once", async () => {
  const user = userEvent.setup();
  const api = seeded();
  const onOpen = vi.fn();
  render(<CardSets api={api} onOpen={onOpen} />);
  const tile = await screen.findByTestId("set-tile");
  expect(tile).toHaveTextContent("Beta blockers");
  expect(tile).toHaveTextContent("2 cards");
  expect(tile).toHaveTextContent("1 draft");
  await user.click(tile);
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ name: "Beta blockers" }));

  await user.click(screen.getByTestId("add-set"));
  await user.type(await screen.findByTestId("set-name"), "Diuretics");
  await waitFor(() => expect(screen.getByTestId("set-course")).toHaveValue(COURSE));
  await user.click(screen.getByTestId("create-set"));
  await waitFor(() =>
    expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Diuretics" })),
  );
  expect((await api.listSets()).map((s) => s.name)).toContain("Diuretics");
});

test("sets: nothing yet offers to make the first one", async () => {
  render(<CardSets api={createMockCardSets()} onOpen={vi.fn()} />);
  expect(await screen.findByTestId("add-first-set")).toBeInTheDocument();
});

test("set page: type a card with Enter, edit one, star, remove, and keep a draft", async () => {
  const user = userEvent.setup();
  const api = seeded();
  const id = await onlySet(api);
  render(<SetPage api={api} setId={id} onBack={vi.fn()} onStudy={vi.fn()} onDeleted={vi.fn()} />);
  await waitFor(() => expect(screen.getAllByTestId("card-row")).toHaveLength(2));

  // Enter in the term goes to the definition; Enter there adds the card and starts the next.
  await user.type(screen.getByTestId("new-front"), "Carvedilol{Enter}");
  expect(screen.getByTestId("new-back")).toHaveFocus();
  await user.type(screen.getByTestId("new-back"), "Alpha and beta{Enter}");
  await waitFor(() => expect(screen.getAllByTestId("card-row")).toHaveLength(3));
  expect(screen.getByTestId("new-front")).toHaveValue("");
  await waitFor(() => expect(screen.getByTestId("new-front")).toHaveFocus());

  // An edit saves when she leaves the field.
  const first = within(screen.getAllByTestId("card-row")[0] as HTMLElement);
  await user.clear(first.getByTestId("card-back"));
  await user.type(first.getByTestId("card-back"), "Non-selective beta blocker");
  await user.tab();
  await waitFor(async () =>
    expect((await api.getSet(id)).cards[0]?.back).toBe("Non-selective beta blocker"),
  );

  await user.click(first.getByTestId("star-card"));
  await waitFor(async () => expect((await api.getSet(id)).cards[0]?.starred).toBe(true));
  expect(screen.getByTestId("study-starred")).toHaveTextContent("Study starred (2)");

  // The agent's draft waits apart until she keeps it.
  expect(within(screen.getByTestId("drafts")).getAllByTestId("draft-row")).toHaveLength(1);
  await user.click(screen.getByTestId("accept-all"));
  await waitFor(() => expect(screen.queryByTestId("drafts")).not.toBeInTheDocument());
  expect(screen.getAllByTestId("card-row")).toHaveLength(4);

  await user.click(
    within(screen.getAllByTestId("card-row")[1] as HTMLElement).getByTestId("remove-card"),
  );
  await waitFor(async () => expect((await api.getSet(id)).cards).toHaveLength(3));
});

test("set page: a pasted list is shown first, then added", async () => {
  const user = userEvent.setup();
  const api = seeded();
  const id = await onlySet(api);
  render(<SetPage api={api} setId={id} onBack={vi.fn()} onStudy={vi.fn()} onDeleted={vi.fn()} />);
  await user.click(await screen.findByTestId("paste-cards"));
  await user.click(screen.getByTestId("paste-text"));
  await user.paste("Bisoprolol - Beta-1 selective\nNebivolol - Releases nitric oxide\noops");
  expect(within(screen.getByTestId("paste-preview")).getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByTestId("paste-skipped")).toHaveTextContent("oops");
  await user.click(screen.getByTestId("paste-add"));
  await waitFor(() => expect(screen.getAllByTestId("card-row")).toHaveLength(4));
});

test("set page: deleting asks first", async () => {
  const user = userEvent.setup();
  const api = seeded();
  const id = await onlySet(api);
  const onDeleted = vi.fn();
  render(<SetPage api={api} setId={id} onBack={vi.fn()} onStudy={vi.fn()} onDeleted={onDeleted} />);
  await user.click(await screen.findByTestId("delete-set"));
  await user.click(await screen.findByRole("button", { name: "Delete" }));
  await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  expect(await api.listSets()).toHaveLength(0);
});

test("study: flips, moves on, leaves drafts out, and can keep to the starred", async () => {
  const user = userEvent.setup();
  const api = seeded();
  const id = await onlySet(api);
  const { unmount } = render(<Study api={api} setId={id} starredOnly={false} onBack={vi.fn()} />);
  const card = await screen.findByTestId("study-card");
  expect(card).toHaveTextContent("Propranolol");
  expect(screen.getByTestId("study-count")).toHaveTextContent("1 / 2");
  expect(card).toHaveAttribute("data-side", "front");
  await user.click(card);
  expect(screen.getByTestId("study-card")).toHaveAttribute("data-side", "back");
  expect(screen.getByTestId("study-card")).toHaveTextContent("Non-selective");
  await user.click(screen.getByTestId("study-next"));
  expect(screen.getByTestId("study-card")).toHaveTextContent("Metoprolol");
  await user.click(screen.getByTestId("study-next"));
  expect(screen.getByTestId("study-done")).toHaveTextContent("That is all 2 cards.");
  unmount();

  render(<Study api={api} setId={id} starredOnly onBack={vi.fn()} />);
  expect(await screen.findByTestId("study-count")).toHaveTextContent("1 / 1");
  expect(screen.getByTestId("study-card")).toHaveTextContent("Metoprolol");
});

test("add to a set: cards from elsewhere go into a new set or one of hers", async () => {
  const user = userEvent.setup();
  const api = seeded();
  const onAdded = vi.fn();
  render(
    <AddToSet
      api={api}
      cards={[
        { front: "Propranolol: class", back: "Beta blocker" },
        { front: "", back: "half a card" },
      ]}
      suggestedName="Propranolol"
      onClose={vi.fn()}
      onAdded={onAdded}
    />,
  );
  // Only the card with both sides counts.
  expect(await screen.findByTestId("add-to-set")).toHaveTextContent("Add (1)");
  await waitFor(() => expect(screen.getByTestId("target-course")).toHaveValue(COURSE));
  expect(screen.getByTestId("target-name")).toHaveValue("Propranolol");
  await user.click(screen.getByTestId("add-to-set"));
  await waitFor(() => expect(onAdded).toHaveBeenCalledWith(expect.anything(), 1));
  const made = (await api.listSets()).find((s) => s.name === "Propranolol");
  expect(made?.cards).toBe(1);
});
