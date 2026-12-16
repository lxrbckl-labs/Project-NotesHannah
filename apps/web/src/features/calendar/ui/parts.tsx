import type { CalendarDay, CalendarExam } from "@notes/schema";
import { CalendarClock, ClipboardCheck, Flame, GraduationCap, NotebookPen } from "lucide-react";
import { Link } from "react-router";
import { Badge } from "../../../components/ui/badge";
import { buttonClass } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { StatTile } from "../../../components/ui/stat";
import { cn } from "../../../lib/cn";
import { longDay, monthTitle, relativeDay } from "../dates";

/** The picked day: its exams and what she studied. `bare` drops the card, for use inside the sidebar. */
export function DayDetail({
  date,
  today,
  day,
  exams,
  bare = false,
}: {
  date: string;
  today: string;
  day: CalendarDay | undefined;
  exams: CalendarExam[];
  bare?: boolean;
}) {
  const future = date > today;
  const accuracy = day && day.answered > 0 ? Math.round((day.correct / day.answered) * 100) : null;
  const body = (
    <>
      <p className="text-label font-medium text-text-muted capitalize">
        {relativeDay(today, date)}
      </p>
      <h2 className="font-display text-title font-semibold">{longDay(date)}</h2>

      {exams.length > 0 ? (
        <section className="mt-4">
          <h3 className="mb-1.5 text-caption font-semibold tracking-wide text-text-muted uppercase">
            {exams.length === 1 ? "Exam" : "Exams"}
          </h3>
          <ul className="grid gap-2">
            {exams.map((e) => (
              <li
                key={e.id}
                data-hue="orange"
                className="rounded-control border border-tone-border bg-tone-soft p-2.5"
              >
                <p className="font-medium text-tone-text">{e.title}</p>
                {e.courseName ? (
                  <p className="text-caption text-text-muted">{e.courseName}</p>
                ) : null}
              </li>
            ))}
          </ul>
          <Link to="/exams" className={cn(buttonClass({ variant: "secondary" }), "mt-2")}>
            <ClipboardCheck size={16} aria-hidden /> Open the exam plan
          </Link>
        </section>
      ) : null}

      <section className="mt-4">
        <h3 className="mb-1.5 text-caption font-semibold tracking-wide text-text-muted uppercase">
          {future ? "Study" : "What you studied"}
        </h3>
        {!day ? (
          <p className="text-ui text-text-muted">
            {future
              ? "Nothing here yet. Come back after you study."
              : date === today
                ? "Nothing yet today."
                : "No study recorded on this day."}
          </p>
        ) : (
          <div className="grid gap-3">
            {day.answered > 0 ? (
              <div>
                <p className="flex items-center gap-2 text-ui">
                  <GraduationCap size={16} aria-hidden className="shrink-0 text-accent" />
                  <span>
                    <strong className="font-semibold">{day.answered}</strong>{" "}
                    {day.answered === 1 ? "question" : "questions"}
                    {accuracy !== null ? `, ${accuracy}% correct` : ""}
                    {day.minutes > 0 ? `, about ${day.minutes} min` : ""}
                  </span>
                </p>
                {day.topics.length > 0 ? (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {day.topics.slice(0, 8).map((t) => (
                      <li key={t.nodeId}>
                        <Link to={`/library/${t.nodeId}`} className="rounded-pill">
                          <Badge hue="teal">
                            {t.name} · {t.count}
                          </Badge>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
            {day.notes.length > 0 ? (
              <div>
                <p className="flex items-center gap-2 text-ui">
                  <NotebookPen size={16} aria-hidden className="shrink-0 text-accent" />
                  <span>
                    Wrote in <strong className="font-semibold">{day.notes.length}</strong>{" "}
                    {day.notes.length === 1 ? "note" : "notes"}
                  </span>
                </p>
                <ul className="mt-1.5 grid gap-1">
                  {day.notes.slice(0, 8).map((n) => (
                    <li
                      key={n.nodeId}
                      className="flex items-baseline justify-between gap-2 text-ui"
                    >
                      <Link
                        to={`/doc/${n.nodeId}`}
                        className="min-w-0 truncate text-accent underline-offset-2 hover:underline"
                      >
                        {n.title}
                      </Link>
                      <span className="shrink-0 text-caption text-text-muted">
                        {n.edits} {n.edits === 1 ? "change" : "changes"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </>
  );
  // Keyed by the date so a new pick eases in again (calendar.css).
  if (bare)
    return (
      <section
        aria-label="The day you picked"
        data-testid="cal-detail"
        key={date}
        className="cal-detail"
      >
        {body}
      </section>
    );
  return (
    <Card
      as="aside"
      aria-label="The day you picked"
      data-testid="cal-detail"
      key={date}
      className="cal-detail"
    >
      {body}
    </Card>
  );
}

/** The exams coming up. `compact` is one column under a small heading, for the sidebar. */
export function Upcoming({
  today,
  exams,
  onPick,
  compact = false,
}: {
  today: string;
  exams: CalendarExam[];
  onPick: (date: string) => void;
  compact?: boolean;
}) {
  if (exams.length === 0) return null;
  return (
    <section aria-labelledby="cal-upcoming" className={compact ? undefined : "mb-6"}>
      <h2
        id="cal-upcoming"
        className={
          compact
            ? "mb-1.5 text-caption font-semibold tracking-wide text-text-muted uppercase"
            : "mb-3 font-display text-title font-semibold"
        }
      >
        Coming up
      </h2>
      <ul className={compact ? "grid gap-2" : "grid gap-2 sm:grid-cols-2 xl:grid-cols-3"}>
        {exams.slice(0, 6).map((e) => (
          <li key={e.id}>
            <button
              type="button"
              onClick={() => onPick(e.date)}
              className="flex w-full items-center gap-3 rounded-card border border-border bg-surface p-3 text-left shadow-card transition-colors duration-(--duration-instant) hover:border-border-strong"
            >
              <span
                data-hue="orange"
                className="flex size-12 shrink-0 flex-col items-center justify-center rounded-control bg-tone-soft text-tone-text"
              >
                <span className="text-caption font-semibold uppercase leading-none">
                  {new Date(`${e.date}T12:00:00`).toLocaleDateString(undefined, { month: "short" })}
                </span>
                <span className="font-display text-title font-semibold leading-tight tabular-nums">
                  {Number(e.date.slice(8))}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.title}</span>
                <span className="block truncate text-caption text-text-muted">
                  {e.courseName ? `${e.courseName} · ` : ""}
                  {relativeDay(today, e.date)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** On a phone the three tiles are narrow: less padding, a smaller figure. */
const TILE = "max-sm:p-2.5 max-sm:[&>div:nth-child(2)]:text-title";

/**
 * The three figures: the next exam, the streak, and the days studied in the month on show. Side by side
 * on the page; `stacked` puts them one under another, for the sidebar's narrow column.
 */
export function Figures({
  today,
  next,
  streak,
  studied,
  month,
  stacked = false,
}: {
  today: string;
  next: CalendarExam | undefined;
  streak: number;
  studied: number;
  month: string;
  stacked?: boolean;
}) {
  return (
    <div
      data-testid="calendar-figures"
      className={cn("cal-stats grid", stacked ? "gap-2" : "mb-5 grid-cols-3 gap-2 sm:gap-3")}
    >
      <StatTile
        className={stacked ? undefined : TILE}
        label="Next exam"
        value={next ? relativeDay(today, next.date) : "None set"}
        hint={next ? next.title : "Add one from Practice, Exams."}
        icon={<CalendarClock />}
        hue="orange"
      />
      <StatTile
        className={stacked ? undefined : TILE}
        label="Streak"
        value={`${streak} ${streak === 1 ? "day" : "days"}`}
        hint={streak > 0 ? "in a row" : "Study today to start one."}
        icon={<Flame />}
        hue="red"
      />
      <StatTile
        className={stacked ? undefined : TILE}
        label="Studied"
        value={`${studied} ${studied === 1 ? "day" : "days"}`}
        hint={`in ${monthTitle(month)}`}
        icon={<GraduationCap />}
        hue="teal"
      />
    </div>
  );
}
