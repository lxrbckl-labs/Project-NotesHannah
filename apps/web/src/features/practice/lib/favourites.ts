import { useCallback, useState } from "react";

/**
 * Favorites in Practice. Lectures, folders and courses use the library's own star (it lives on the
 * server, so it is the same on every device). Exams have no star on the server, so an exam's star is
 * kept in this browser, the way the other view choices here are. The All or Favorites choice is
 * remembered in this browser too, one per page.
 */
export type StarFilter = "all" | "favorites";

export const FILTER_KEYS = {
  start: "notes-practice-filter",
  exams: "notes-exams-filter",
} as const;
export const EXAM_STARS_KEY = "notes-starred-exams";

function readFilter(key: string): StarFilter {
  try {
    return localStorage.getItem(key) === "favorites" ? "favorites" : "all";
  } catch {
    return "all";
  }
}

export function useStarFilter(key: string) {
  const [filter, setFilter] = useState<StarFilter>(() => readFilter(key));
  const change = useCallback(
    (next: StarFilter) => {
      setFilter(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // Private window: the filter still applies, it just is not remembered.
      }
    },
    [key],
  );
  return [filter, change] as const;
}

function readExamStars(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(EXAM_STARS_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** The exams she starred in this browser. */
export function useExamStars() {
  const [stars, setStars] = useState<ReadonlySet<string>>(readExamStars);
  const set = useCallback((examId: string, on: boolean) => {
    setStars((old) => {
      if (old.has(examId) === on) return old;
      const next = new Set(old);
      if (on) next.add(examId);
      else next.delete(examId);
      try {
        localStorage.setItem(EXAM_STARS_KEY, JSON.stringify([...next]));
      } catch {
        // Not remembered after a reload, but the star shows for now.
      }
      return next;
    });
  }, []);
  return { stars, set };
}

/** Starred items first, each group keeping the order it came in. */
export function starredFirst<T>(items: readonly T[], starred: (item: T) => boolean): T[] {
  return [...items.filter(starred), ...items.filter((item) => !starred(item))];
}
