import type { Draft } from "../answers";
import {
  type Answer,
  type GradeResult,
  type QuestionOutcome,
  type ServedCase,
  type ServedPart,
  type ServedQuestion,
  TYPE_LABELS,
} from "../types";

/**
 * A question as plain text, with her answer and, once it is graded, the result and the explanation. It is
 * what "Copy question" puts on the clipboard, so she can paste it into Claude, ChatGPT or a message and
 * ask for a fuller explanation with everything the question showed her (Alex, 2026-12-15).
 *
 * Only what is already on her screen goes in: before she answers, the server has not sent the correct
 * answer, so the text cannot give it away.
 */

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const letter = (i: number) => LETTERS[i] ?? String(i + 1);

/** Light markdown and the blank markers, as words someone can read in a chat box. */
function plain(text: string): string {
  return text.replace(/\{\{(\d+)\}\}/g, "____($1)").trim();
}

type AnyAnswer = Answer | NonNullable<Draft> | null | undefined;

function partLines(part: ServedPart | ServedCase, answer: AnyAnswer): string[] {
  const out: string[] = [];
  const a = (answer ?? null) as Record<string, unknown> | null;
  const mine = (text: string) => out.push("", `My answer: ${text}`);
  const none = () => out.push("", "My answer: (none yet)");
  switch (part.type) {
    case "multiple_choice":
    case "select_all": {
      out.push(plain(part.prompt), "");
      part.options.forEach((o, i) => {
        out.push(`${letter(i)}. ${plain(o.text)}`);
      });
      const picked = new Set<string>(
        part.type === "multiple_choice"
          ? typeof a?.optionId === "string"
            ? [a.optionId]
            : []
          : Array.isArray(a?.optionIds)
            ? (a.optionIds as string[])
            : [],
      );
      const chosen = part.options
        .map((o, i) => (picked.has(o.id) ? `${letter(i)}. ${plain(o.text)}` : null))
        .filter((x): x is string => x !== null);
      if (chosen.length > 0) mine(chosen.join("; "));
      else none();
      break;
    }
    case "matching": {
      out.push(plain(part.prompt), "", "Match each of these:");
      for (const l of part.lefts) out.push(`- ${plain(l.text)}`);
      out.push("", "with one of these:");
      for (const r of part.rights) out.push(`- ${plain(r)}`);
      const matches = Array.isArray(a?.matches)
        ? (a.matches as { pairId: string; right: string }[])
        : [];
      const lines = part.lefts
        .map((l) => {
          const m = matches.find((x) => x.pairId === l.id);
          return m?.right ? `${plain(l.text)} -> ${plain(m.right)}` : null;
        })
        .filter((x): x is string => x !== null);
      if (lines.length > 0) {
        out.push("", "My answer:");
        for (const line of lines) out.push(`- ${line}`);
      } else none();
      break;
    }
    case "fill_blank": {
      out.push(plain(part.text));
      const blanks = Array.isArray(a?.blanks) ? (a.blanks as string[]) : [];
      if (blanks.some((b) => b.trim())) {
        mine(blanks.map((b, i) => `(${i + 1}) ${b.trim() || "(blank)"}`).join(", "));
      } else none();
      break;
    }
    case "calculation": {
      out.push(plain(part.prompt));
      const response = typeof a?.response === "string" ? a.response.trim() : "";
      const unit = typeof a?.unit === "string" ? a.unit.trim() : "";
      if (response) mine(`${response}${unit ? ` ${unit}` : ""}`);
      else none();
      break;
    }
    case "flashcard": {
      out.push(plain(part.front));
      if (typeof a?.rating === "string") mine(`I rated my recall "${a.rating}".`);
      break;
    }
    case "free_response": {
      out.push(plain(part.prompt));
      const text = typeof a?.text === "string" ? a.text.trim() : "";
      if (text) mine(text);
      else none();
      break;
    }
    case "case": {
      out.push(plain(part.vignette));
      const answers = Array.isArray(a?.parts) ? (a.parts as AnyAnswer[]) : [];
      part.parts.forEach((p, i) => {
        out.push("", `Part ${i + 1} (${TYPE_LABELS[p.type]})`, ...partLines(p, answers[i]));
      });
      break;
    }
  }
  if (part.image) out.push("", "(The question also shows a picture, which is not copied here.)");
  return out;
}

function resultLines(result: GradeResult, heading = "Result"): string[] {
  const verdict = result.selfGraded
    ? "Graded by me"
    : result.correct
      ? "Correct"
      : result.score > 0
        ? "Partly correct"
        : "Incorrect";
  const out = [`${heading}: ${verdict} (${result.points} of ${result.maxPoints} points)`];
  if (result.correctAnswer.text.trim())
    out.push(`Correct answer: ${result.correctAnswer.text.trim()}`);
  for (const f of result.feedback) {
    if (f.message.trim()) out.push(`- ${f.label ? `${f.label}: ` : ""}${f.message.trim()}`);
  }
  return out;
}

export function questionText(input: {
  question: ServedQuestion;
  /** Where it is from: "Calculations quiz", "Lecture 7". */
  scopeLabel?: string | undefined;
  answer?: AnyAnswer;
  outcome?: QuestionOutcome | null | undefined;
}): string {
  const { question, scopeLabel, answer, outcome } = input;
  const out: string[] = [
    `Practice question (${TYPE_LABELS[question.type]})${scopeLabel ? ` from "${scopeLabel}"` : ""}`,
    "",
    "QUESTION",
    ...partLines(question, answer),
  ];
  if (outcome) {
    out.push("", "RESULT", ...resultLines(outcome.result));
    outcome.result.parts?.forEach((p, i) => {
      out.push(...resultLines(p, `Part ${i + 1}`));
      const why = outcome.partExplanations?.[i]?.trim();
      if (why) out.push(`Part ${i + 1} explanation: ${why}`);
    });
    if (outcome.explanation.trim()) out.push("", "EXPLANATION GIVEN", outcome.explanation.trim());
    const sources = outcome.citations
      .map((c) => (c as { label?: unknown }).label)
      .filter((l): l is string => typeof l === "string" && l.trim().length > 0);
    if (sources.length > 0) out.push("", `From my notes: ${[...new Set(sources)].join("; ")}`);
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Put text on the clipboard. False when the browser refuses (an old browser, or a page not in focus). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
