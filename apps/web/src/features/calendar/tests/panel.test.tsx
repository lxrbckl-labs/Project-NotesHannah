import type { CalendarResponse } from "@notes/schema";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { CalendarPage } from "../CalendarPage";
import { addDays, dayKey, longDay } from "../dates";
import { CalendarPanel, CalendarPanelProvider } from "../ui/panel";

const today = dayKey(new Date());
const first = `${today.slice(0, 8)}01`;
const examDate = addDays(today, 3);

vi.mock("../../../lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../../lib/api")>();
  const body = (): CalendarResponse => ({
    from: today,
    to: today,
    today,
    streak: 2,
    exams: [
      { id: "e1", title: "Pharm midterm", date: examDate, courseId: "c1", courseName: "Pharm" },
    ],
    days: [{ date: today, answered: 4, correct: 3, minutes: 6, topics: [], notes: [] }],
  });
  return { ...real, appHttp: { ...real.appHttp, get: vi.fn(async () => body()) } };
});

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

const withPanel = () =>
  render(
    wrap(
      <CalendarPanelProvider>
        <CalendarPanel />
        <CalendarPage />
      </CalendarPanelProvider>,
    ),
  );

describe("CalendarPanel", () => {
  it("holds the day details and the upcoming exams, and the page leaves them out", async () => {
    withPanel();
    const panel = screen.getByTestId("calendar-panel");
    expect(await within(panel).findByTestId("cal-detail")).toBeInTheDocument();
    expect(await within(panel).findByRole("button", { name: /Pharm midterm/ })).toBeInTheDocument();
    expect(screen.getAllByTestId("cal-detail")).toHaveLength(1);
    expect(screen.queryByText("Coming up")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Pharm midterm/ })).toHaveLength(1);
  });

  it("shows a newly picked day in the panel", async () => {
    const user = userEvent.setup();
    withPanel();
    const panel = screen.getByTestId("calendar-panel");
    await within(panel).findByTestId("cal-detail");
    await waitFor(() => expect(screen.getAllByTestId("cal-day").length).toBeGreaterThan(27));
    const cell = screen
      .getAllByTestId("cal-day")
      .find((c) => c.getAttribute("data-date") === first);
    expect(cell).toBeDefined();
    await user.click(cell as HTMLElement);
    await waitFor(() =>
      expect(within(panel).getByTestId("cal-detail")).toHaveTextContent(longDay(first)),
    );
    expect(cell).toHaveAttribute("aria-pressed", "true");
  });

  it("jumps to an exam's date from the list", async () => {
    const user = userEvent.setup();
    withPanel();
    const panel = screen.getByTestId("calendar-panel");
    await user.click(await within(panel).findByRole("button", { name: /Pharm midterm/ }));
    await waitFor(() =>
      expect(
        screen.getAllByTestId("cal-day").find((c) => c.getAttribute("data-date") === examDate),
      ).toHaveAttribute("aria-pressed", "true"),
    );
  });

  it("puts the month controls in the subheader", async () => {
    render(wrap(<CalendarPage />));
    const bar = await screen.findByTestId("calendar-subheader");
    expect(within(bar).getByRole("button", { name: "Today" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Previous month" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Next month" })).toBeInTheDocument();
  });

  it("keeps the details and upcoming on the page when there is no sidebar", async () => {
    render(wrap(<CalendarPage />));
    expect(await screen.findByTestId("cal-detail")).toBeInTheDocument();
    expect(await screen.findByText("Coming up")).toBeInTheDocument();
  });
});
