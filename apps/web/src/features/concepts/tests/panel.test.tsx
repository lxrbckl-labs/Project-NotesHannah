import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConceptsIndex } from "../ConceptsIndex";
import { createMockConceptsStore } from "../store/mock";
import { ConceptsPanel, ConceptsPanelProvider } from "../ui/panel";

vi.mock("../ui/ask", () => ({
  AskButton: () => null,
  RequestComposer: () => null,
}));

function index(tab?: string) {
  return (
    <ConceptsIndex
      store={createMockConceptsStore()}
      openSource={vi.fn()}
      openNode={vi.fn()}
      params={{}}
      search={new URLSearchParams(tab ? { tab } : {})}
    />
  );
}

describe("ConceptsPanel", () => {
  it("holds the kind filters, and the page leaves its own out", async () => {
    render(
      <ConceptsPanelProvider>
        <ConceptsPanel />
        {index()}
      </ConceptsPanelProvider>,
    );
    await screen.findByTestId("concept-list");
    const panel = screen.getByTestId("concepts-panel");
    expect(await within(panel).findByRole("button", { name: /^Mechanism/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Mechanism/ })).toHaveLength(1);
  });

  it("filters the grid from the panel", async () => {
    const user = userEvent.setup();
    render(
      <ConceptsPanelProvider>
        <ConceptsPanel />
        {index()}
      </ConceptsPanelProvider>,
    );
    await screen.findByTestId("concept-list");
    const panel = screen.getByTestId("concepts-panel");
    const chip = await within(panel).findByRole("button", { name: /^Mechanism/ });
    await user.click(chip);
    await waitFor(() => expect(screen.getAllByTestId("concept-row")).toHaveLength(5));
    expect(chip).toHaveAttribute("aria-pressed", "true");
  });

  it("puts the tabs and the search in the subheader", async () => {
    render(index());
    const bar = await screen.findByTestId("concepts-subheader");
    expect(within(bar).getAllByRole("tab")).toHaveLength(4);
    expect(within(bar).getByRole("tab", { name: "Ask" })).toBeInTheDocument();
    expect(within(bar).getByTestId("concept-search")).toBeInTheDocument();
    expect(within(screen.getByTestId("concepts-index")).queryByRole("tab")).toBeNull();
  });

  it("says the filters belong to Browse on the other tabs", async () => {
    render(
      <ConceptsPanelProvider>
        <ConceptsPanel />
        {index("compare")}
      </ConceptsPanelProvider>,
    );
    expect(await screen.findByText("Filters apply to Browse.")).toBeInTheDocument();
  });
});
