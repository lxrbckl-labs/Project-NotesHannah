import type { CalendarDay, CalendarExam } from "@notes/schema";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLayout } from "../../../lib/useMedia";
import { DayDetail, Figures, Upcoming } from "./parts";

/** What the page lets the sidebar show. The page owns the state; the panel only reads and asks. */
export interface CalendarPanelModel {
  /** The day she picked, as yyyy-mm-dd, and today. */
  date: string;
  today: string;
  day: CalendarDay | undefined;
  /** The exams on the picked day. */
  exams: CalendarExam[];
  /** The exams coming up, whatever month is on screen. */
  upcoming: CalendarExam[];
  /** Jump the month and the pick to an exam's date. */
  onPick: (date: string) => void;
  /** The three figures: the next exam, the streak, and the days studied in the month on show. */
  next: CalendarExam | undefined;
  streak: number;
  studied: number;
  month: string;
}

interface Bridge {
  model: CalendarPanelModel | null;
  /** True while the sidebar panel is on screen. */
  hosted: boolean;
  publish: (model: CalendarPanelModel | null) => void;
  setHosted: (hosted: boolean) => void;
}

// No provider (the page on its own, in tests) means no sidebar: the page keeps its own details.
const BridgeContext = createContext<Bridge | null>(null);

/** Put once above the shell, so the Calendar page and the shell's right sidebar can see each other. */
export function CalendarPanelProvider({ children }: { children: ReactNode }) {
  const [model, setModel] = useState<CalendarPanelModel | null>(null);
  const [hosted, setHosted] = useState(false);
  const publish = useCallback((next: CalendarPanelModel | null) => setModel(next), []);
  const value = useMemo(() => ({ model, hosted, publish, setHosted }), [model, hosted, publish]);
  return <BridgeContext value={value}>{children}</BridgeContext>;
}

/**
 * For the page: hands its state to the sidebar, and says whether the sidebar owns the three figures, the day
 * details and the upcoming exams. On a computer it always does, open or closed: closing the sidebar puts them away, it does
 * not move them back onto the page. A phone or tablet has no right sidebar, so there the page keeps them.
 */
export function usePublishCalendarPanel(model: CalendarPanelModel): boolean {
  const bridge = use(BridgeContext);
  const layout = useLayout();
  const publish = bridge?.publish;
  const { date, today, day, exams, upcoming, onPick, next, streak, studied, month } = model;
  useEffect(() => {
    publish?.({ date, today, day, exams, upcoming, onPick, next, streak, studied, month });
  }, [publish, date, today, day, exams, upcoming, onPick, next, streak, studied, month]);
  // Leaving the page takes the details out of the sidebar.
  useEffect(() => () => publish?.(null), [publish]);
  if (!bridge) return false;
  return layout === "computer" || bridge.hosted;
}

/**
 * The right sidebar on the Calendar page: the three figures, the picked day's details, then the exams coming up. It is the
 * app's own right sidebar, drawn by the shell (app/AppShell), so its button in the header opens and
 * closes it. The page keeps the state (CalendarPage).
 */
export function CalendarPanel() {
  const bridge = use(BridgeContext);
  const setHosted = bridge?.setHosted;
  useEffect(() => {
    setHosted?.(true);
    return () => setHosted?.(false);
  }, [setHosted]);
  const model = bridge?.model ?? null;
  return (
    <aside
      data-testid="calendar-panel"
      aria-label="Calendar"
      className="flex w-full min-w-0 flex-col border-l border-border bg-surface"
    >
      <div className="flex items-center gap-2 border-b border-border p-2">
        <h2 className="min-w-0 flex-1 px-1 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted">
          Calendar
        </h2>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {model ? (
          <>
            <Figures
              stacked
              today={model.today}
              next={model.next}
              streak={model.streak}
              studied={model.studied}
              month={model.month}
            />
            <hr className="-mx-3 border-border" />
            <DayDetail
              bare
              date={model.date}
              today={model.today}
              day={model.day}
              exams={model.exams}
            />
            {model.upcoming.length > 0 ? (
              <>
                {/* The body is padded by p-3; the line runs out to both edges of the sidebar. */}
                <hr className="-mx-3 border-border" />
                <Upcoming
                  compact
                  today={model.today}
                  exams={model.upcoming}
                  onPick={model.onPick}
                />
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </aside>
  );
}
