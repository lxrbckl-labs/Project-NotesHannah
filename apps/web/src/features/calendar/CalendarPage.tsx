import type { CalendarDay, CalendarExam, CalendarResponse } from "@notes/schema";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, PenLine } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Page } from "../../components/Page";
import { Button, IconButton } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { BAR_BUTTON, TRACK } from "../../components/ui/section-bar";
import { ErrorState } from "../../components/ui/states";
import { Subheader } from "../../components/ui/subheader";
import { appHttp } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useHotkey } from "../hotkeys";
import {
  addDays,
  addMonths,
  dayKey,
  longDay,
  monthGrid,
  monthKey,
  monthTitle,
  studyLevel,
  WEEKDAYS,
} from "./dates";
import { usePublishCalendarPanel } from "./ui/panel";
import { DayDetail, Figures, Upcoming } from "./ui/parts";
import "./calendar.css";

/** On a phone the three figures share one row: less padding and a smaller number. */

const NO_EXAMS: CalendarExam[] = [];

const offset = () => -new Date().getTimezoneOffset();

function useCalendar(from: string, to: string) {
  return useQuery({
    queryKey: ["calendar", from, to],
    queryFn: () =>
      appHttp.get<CalendarResponse>("/calendar", { from, to, utcOffsetMinutes: offset() }),
    placeholderData: keepPreviousData,
  });
}

/** The month at a glance: exams on their dates, the days she studied, and what she did on each. */
export function CalendarPage() {
  const today = dayKey(new Date());
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [picked, setPicked] = useState(today);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const from = weeks[0]?.[0]?.key ?? today;
  const to = weeks[weeks.length - 1]?.[6]?.key ?? today;
  const shown = useCalendar(from, to);
  // What is coming, whatever month is on screen.
  const ahead = useCalendar(today, addDays(today, 60));

  const days = useMemo(
    () => new Map((shown.data?.days ?? []).map((d) => [d.date, d])),
    [shown.data],
  );
  const exams = useMemo(() => {
    const map = new Map<string, CalendarExam[]>();
    for (const e of shown.data?.exams ?? []) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [shown.data]);

  const studiedThisMonth = [...days.keys()].filter((d) => d.slice(0, 7) === month).length;
  const next = ahead.data?.exams[0];
  const streak = ahead.data?.streak ?? shown.data?.streak ?? 0;

  const pickedExams = exams.get(picked) ?? NO_EXAMS;
  const upcoming = ahead.data?.exams ?? NO_EXAMS;
  const pickDate = useCallback((date: string) => {
    setMonth(date.slice(0, 7));
    setPicked(date);
  }, []);
  // On a computer the sidebar holds the three figures, the day's details and what is coming up; the page keeps them only
  // where there is no sidebar (a phone or tablet, or the page on its own in a test).
  const inPanel = usePublishCalendarPanel({
    date: picked,
    today,
    day: days.get(picked),
    exams: pickedExams,
    upcoming,
    onPick: pickDate,
    next,
    streak,
    studied: studiedThisMonth,
    month,
  });

  const go = (by: number) => {
    const target = addMonths(month, by);
    setMonth(target);
    // Keep a day selected in the month on screen.
    setPicked(target === today.slice(0, 7) ? today : `${target}-01`);
  };
  const toToday = () => {
    setMonth(today.slice(0, 7));
    setPicked(today);
  };
  // The month's keys (features/hotkeys/registry.ts, "Calendar").
  useHotkey("calendar.prev", () => go(-1));
  useHotkey("calendar.next", () => go(1));
  useHotkey("calendar.today", toToday);

  return (
    <>
      {/* The page's one bar, full width and outside the padded column: the month and its controls. */}
      <Subheader data-testid="calendar-subheader">
        {/* The same rounded track as the other pages' bars, so every subheader has the same shape. */}
        <div className={cn(TRACK, "flex-nowrap")}>
          <h2 className="min-w-0 flex-1 truncate px-2 font-display text-title font-semibold">
            {monthTitle(month)}
          </h2>
          <Button size="sm" className={BAR_BUTTON} hotkey="calendar.today" onClick={toToday}>
            Today
          </Button>
          <IconButton
            size="sm"
            className={BAR_BUTTON}
            aria-label="Previous month"
            hotkey="calendar.prev"
            onClick={() => go(-1)}
          >
            <ChevronLeft size={20} />
          </IconButton>
          <IconButton
            size="sm"
            className={BAR_BUTTON}
            aria-label="Next month"
            hotkey="calendar.next"
            onClick={() => go(1)}
          >
            <ChevronRight size={20} />
          </IconButton>
        </div>
      </Subheader>
      {/* The month fills the page area, with the same margin on every side (Alex, 2026-12-15). The usual
          centred column left wide margins at the sides and a narrow one at the top on a wide window. */}
      <Page className="max-w-none! pb-4! md:pb-8!">
        {/* No title or description here: she came by the sidebar's Calendar entry, and the bar above names
            the month (Alex, 2026-12-15). The page keeps a heading for screen readers. */}
        <h1 className="sr-only">Calendar</h1>

        {inPanel ? null : (
          <Figures
            today={today}
            next={next}
            streak={streak}
            studied={studiedThisMonth}
            month={month}
          />
        )}

        {/* What is coming sits above the month, right under the three figures (Alex, 2026-11-21). */}
        {inPanel ? null : <Upcoming today={today} exams={upcoming} onPick={pickDate} />}

        {shown.isError ? (
          <ErrorState error={shown.error} onRetry={() => shown.refetch()} />
        ) : (
          <div
            className={cn(
              "grid items-start gap-5",
              !inPanel && "xl:grid-cols-[minmax(0,1fr)_20rem]",
            )}
          >
            <Card as="section" padding="sm" aria-label={monthTitle(month)}>
              <div
                aria-busy={shown.isFetching}
                // The month slides in a little each time it changes (calendar.css).
                key={month}
                className="cal-month"
              >
                <div className="grid grid-cols-7">
                  {WEEKDAYS.map((w) => (
                    <div
                      key={w}
                      aria-hidden
                      className="pb-1 text-center text-caption font-semibold tracking-wide text-text-muted uppercase"
                    >
                      {w}
                    </div>
                  ))}
                </div>
                {weeks.map((week) => (
                  <div key={week[0]?.key} className="grid grid-cols-7 gap-1 pb-1">
                    {week.map(({ key, inMonth }) => (
                      <DayCell
                        key={key}
                        date={key}
                        inMonth={inMonth}
                        today={key === today}
                        picked={key === picked}
                        tall={inPanel}
                        day={days.get(key)}
                        exams={exams.get(key) ?? NO_EXAMS}
                        onPick={() => setPicked(key)}
                      />
                    ))}
                  </div>
                ))}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-caption text-text-muted">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2.5 rounded-pill bg-hue-orange-solid" /> Exam
                </span>
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="flex gap-0.5">
                    <span className="cal-level size-2.5 rounded-inline" data-level="1" />
                    <span className="cal-level size-2.5 rounded-inline" data-level="2" />
                    <span className="cal-level size-2.5 rounded-inline" data-level="3" />
                  </span>
                  Studied: a little, some, a lot
                </span>
              </div>
            </Card>

            {inPanel ? null : (
              <DayDetail date={picked} today={today} day={days.get(picked)} exams={pickedExams} />
            )}
          </div>
        )}
      </Page>
    </>
  );
}

function DayCell({
  date,
  inMonth,
  today,
  picked,
  tall,
  day,
  exams,
  onPick,
}: {
  date: string;
  inMonth: boolean;
  today: boolean;
  picked: boolean;
  /** Room to spare (the month has the page's full width): the cell is taller, its content the same. */
  tall: boolean;
  day: CalendarDay | undefined;
  exams: CalendarExam[];
  onPick: () => void;
}) {
  const level = studyLevel(day);
  const words = [
    longDay(date),
    today ? "today" : "",
    exams.length > 0 ? `${exams.length} ${exams.length === 1 ? "exam" : "exams"}` : "",
    level > 0 ? "studied" : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <div>
      <button
        type="button"
        onClick={onPick}
        aria-label={words}
        aria-pressed={picked}
        data-testid="cal-day"
        data-date={date}
        data-level={level}
        data-today={today || undefined}
        className={cn(
          "cal-day cal-level flex h-16 w-full flex-col items-stretch gap-0.5 rounded-control border p-1 text-left transition-colors duration-(--duration-instant) md:h-24 md:p-1.5",
          tall && "xl:h-32",
          picked
            ? "border-accent ring-2 ring-accent/30"
            : "border-border hover:border-border-strong",
          !inMonth && "opacity-45",
        )}
      >
        <span className="flex items-center justify-between gap-1">
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-pill text-label font-semibold tabular-nums",
              today ? "bg-accent text-accent-contrast" : "text-text",
            )}
          >
            {Number(date.slice(8))}
          </span>
          {level > 0 ? (
            <span aria-hidden className="text-accent">
              <PenLine size={12} />
            </span>
          ) : null}
        </span>
        {/* A phone has room for a dot; from tablet width up the exam's name fits. */}
        {exams.length > 0 ? (
          <>
            <span aria-hidden className="flex gap-0.5 md:hidden">
              {exams.slice(0, 3).map((e) => (
                <span key={e.id} className="size-2 rounded-pill bg-hue-orange-solid" />
              ))}
            </span>
            <span aria-hidden className="hidden min-w-0 flex-col gap-0.5 md:flex">
              {exams.slice(0, 2).map((e) => (
                <span
                  key={e.id}
                  className="truncate rounded-inline bg-hue-orange-soft px-1 text-caption font-medium text-hue-orange-text"
                >
                  {e.title}
                </span>
              ))}
              {exams.length > 2 ? (
                <span className="text-caption text-text-muted">+{exams.length - 2} more</span>
              ) : null}
            </span>
          </>
        ) : null}
      </button>
    </div>
  );
}
