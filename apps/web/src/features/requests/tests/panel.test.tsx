import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RequestsView } from "../RequestsView";
import { createMockRequestsStore } from "../store/mock";
import { RequestsPanel, RequestsPanelProvider } from "../ui/panel";

const NOW = Date.parse("2026-11-15T10:00:00Z");

function setup() {
  localStorage.clear();
  const store = createMockRequestsStore({ now: () => NOW });
  return render(
    <RequestsPanelProvider>
      <RequestsPanel />
      <RequestsView
        store={store}
        openSource={vi.fn()}
        openNode={vi.fn()}
        onOpenDocument={vi.fn()}
        onOpenQuestion={vi.fn()}
        onOpenConcept={vi.fn()}
      />
    </RequestsPanelProvider>,
  );
}

describe("RequestsPanel", () => {
  it("holds the controls, and the page leaves its own out", async () => {
    setup();
    await screen.findAllByTestId("request-card");
    const panel = screen.getByTestId("requests-panel");
    expect(within(panel).getByTestId("new-request")).toBeInTheDocument();
    expect(within(panel).getAllByTestId(/^filter-/)).toHaveLength(6);
    // One of each on screen, never a second set in the page.
    expect(screen.getAllByTestId("new-request")).toHaveLength(1);
    expect(screen.getAllByTestId("filter-done")).toHaveLength(1);
    expect(screen.getAllByLabelText("Filter requests by status")).toHaveLength(1);
  });

  it("filters the list from the panel", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findAllByTestId("request-card");
    const panel = screen.getByTestId("requests-panel");
    await user.click(within(panel).getByTestId("filter-done"));
    await waitFor(() => {
      const cards = screen.getAllByTestId("request-card");
      expect(cards.length).toBe(6);
      for (const card of cards) expect(card).toHaveAttribute("data-status", "done");
    });
    expect(within(panel).getByTestId("filter-done")).toHaveAttribute("aria-pressed", "true");
  });

  it("opens the composer from the panel", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findAllByTestId("request-card");
    await user.click(within(screen.getByTestId("requests-panel")).getByTestId("new-request"));
    expect(await screen.findByTestId("composer-target")).toBeInTheDocument();
  });

  // The tests run at computer width. There the sidebar owns the controls even while it is closed.
  it("keeps the controls off the page when the sidebar is closed on a computer", async () => {
    const store = createMockRequestsStore({ now: () => NOW });
    const view = (
      <RequestsView
        store={store}
        openSource={vi.fn()}
        openNode={vi.fn()}
        onOpenDocument={vi.fn()}
        onOpenQuestion={vi.fn()}
        onOpenConcept={vi.fn()}
      />
    );
    const { rerender } = render(
      <RequestsPanelProvider>
        <RequestsPanel />
        {view}
      </RequestsPanelProvider>,
    );
    await screen.findAllByTestId("request-card");
    expect(screen.getByTestId("requests-panel")).toBeInTheDocument();
    rerender(<RequestsPanelProvider>{view}</RequestsPanelProvider>);
    await waitFor(() => expect(screen.queryByTestId("requests-panel")).toBeNull());
    expect(screen.queryByTestId("new-request")).toBeNull();
    expect(screen.queryByTestId("filter-all")).toBeNull();
    expect(screen.getAllByTestId("request-card").length).toBeGreaterThan(0);
  });
});
