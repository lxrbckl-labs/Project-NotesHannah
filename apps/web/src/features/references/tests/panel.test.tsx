import type { SavedReference } from "@notes/schema";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReferencesPanel, ReferencesPanelProvider } from "../panel";
import { ReferencesPage } from "../ReferencesPage";

function ref(
  id: string,
  title: string,
  kind: SavedReference["kind"],
  course: [string, string] | null,
): SavedReference {
  return {
    id,
    title,
    url: `https://example.org/${id}`,
    note: "",
    kind,
    source: null,
    favourite: false,
    places: course
      ? [
          {
            nodeId: `n-${id}`,
            name: "Lecture",
            kind: "lecture",
            path: "Fall / Lecture",
            courseId: course[0],
            courseName: course[1],
            trashed: false,
          },
        ]
      : [],
    createdBy: "user",
    createdAt: 1,
    updatedAt: 1,
  } as unknown as SavedReference;
}

const LIST = [
  ref("a", "Alpha guideline", "guideline", ["c1", "Pharmacotherapy I"]),
  ref("b", "Beta calculator", "calculator", ["c2", "Pathophysiology"]),
  ref("c", "Gamma guideline", "guideline", null),
];

vi.mock("../queries", () => ({
  useReferences: () => ({
    isPending: false,
    isError: false,
    data: LIST,
    refetch: vi.fn(),
  }),
}));
vi.mock("../ReferenceForm", () => ({ ReferenceForm: () => null }));
vi.mock("../ReferenceItem", () => ({
  ReferenceItem: ({ reference }: { reference: SavedReference }) => (
    <li data-testid="reference-row">{reference.title}</li>
  ),
}));

function withPanel() {
  return render(
    <ReferencesPanelProvider>
      <ReferencesPanel />
      <ReferencesPage />
    </ReferencesPanelProvider>,
  );
}

describe("ReferencesPanel", () => {
  it("holds the add button and the chips, and the page leaves its own out", async () => {
    withPanel();
    const panel = screen.getByTestId("references-panel");
    expect(await within(panel).findByTestId("new-reference")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Pathophysiology" })).toBeInTheDocument();
    expect(screen.getAllByTestId("new-reference")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "All kinds" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Pathophysiology" })).toHaveLength(1);
  });

  it("filters the list from the panel, and clears there", async () => {
    const user = userEvent.setup();
    withPanel();
    const panel = screen.getByTestId("references-panel");
    expect(screen.getAllByTestId("reference-row")).toHaveLength(3);
    expect(within(panel).queryByRole("button", { name: "Clear the filters" })).toBeNull();
    const chip = await within(panel).findByRole("button", { name: "Calculator" });
    await user.click(chip);
    expect(screen.getAllByTestId("reference-row")).toHaveLength(1);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    await user.click(within(panel).getByRole("button", { name: "Clear the filters" }));
    expect(screen.getAllByTestId("reference-row")).toHaveLength(3);
    await user.click(within(panel).getByRole("button", { name: "Pharmacotherapy I" }));
    expect(screen.getAllByTestId("reference-row")).toHaveLength(1);
  });

  it("keeps the chips and the add button on the page when there is no panel", () => {
    render(<ReferencesPage />);
    expect(screen.getByRole("button", { name: "All kinds" })).toBeInTheDocument();
    expect(screen.getByTestId("new-reference")).toBeInTheDocument();
  });

  it("puts the text filter in the subheader", async () => {
    const user = userEvent.setup();
    withPanel();
    const bar = screen.getByTestId("references-subheader");
    const box = within(bar).getByTestId("reference-search");
    expect(box).toHaveAttribute("placeholder", "Filter by title, note or address");
    expect(screen.getByRole("searchbox", { name: "Filter your references" })).toBe(box);
    await user.type(box, "beta");
    expect(screen.getAllByTestId("reference-row")).toHaveLength(1);
  });
});
