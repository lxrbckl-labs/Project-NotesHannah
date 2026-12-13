import { useCallback, useState } from "react";

const KEY = "notes-exams-used";

function read(): Record<string, number> {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return value && typeof value === "object" ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * When she last used each exam on this device (practised for it or edited it), by exam id. Kept in
 * the browser: the server knows when an exam was made, not when it was last worked on.
 */
export function useExamsUsed(): { used: Record<string, number>; touch: (examId: string) => void } {
  const [used, setUsed] = useState(read);
  const touch = useCallback((examId: string) => {
    const next = { ...read(), [examId]: Date.now() };
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private mode or a full store: the row just does not reorder.
    }
    setUsed(next);
  }, []);
  return { used, touch };
}
