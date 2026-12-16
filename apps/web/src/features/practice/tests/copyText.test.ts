import { describe, expect, it } from "vitest";
import { questionText } from "../lib/copyText";
import type { QuestionOutcome, ServedQuestion } from "../types";

const base = {
  index: 1,
  questionId: "q1",
  tags: [],
  difficulty: 2,
  generalKnowledge: false,
  saved: false,
};

const grade = (correct: boolean, text: string, message = "") => ({
  correct,
  score: correct ? 1 : 0,
  points: correct ? 1 : 0,
  maxPoints: 1,
  selfGraded: false,
  malformed: false,
  feedback: message ? [{ label: "Answer", correct, code: "x", message }] : [],
  correctAnswer: { text, data: null },
});

describe("copying a question as text", () => {
  const choice: ServedQuestion = {
    ...base,
    type: "multiple_choice",
    prompt: "Which receptor does atropine block?",
    options: [
      { id: "a", text: "Nicotinic" },
      { id: "b", text: "Muscarinic" },
    ],
  };

  it("before answering: the question and its options, and no answer to give away", () => {
    const text = questionText({ question: choice, scopeLabel: "Exam 3" });
    expect(text).toContain('Practice question (Multiple choice) from "Exam 3"');
    expect(text).toContain("A. Nicotinic");
    expect(text).toContain("B. Muscarinic");
    expect(text).toContain("My answer: (none yet)");
    expect(text).not.toContain("RESULT");
    expect(text).not.toContain("Correct answer");
  });

  it("after answering: her pick, the result, the correct answer and the explanation", () => {
    const outcome: QuestionOutcome = {
      index: 1,
      questionId: "q1",
      result: grade(false, "Muscarinic", "Atropine is an antimuscarinic."),
      explanation: "It competes with acetylcholine at muscarinic receptors.",
      citations: [],
      generalKnowledge: false,
      notebook: "added",
    };
    const text = questionText({
      question: choice,
      answer: { type: "multiple_choice", optionId: "a" },
      outcome,
    });
    expect(text).toContain("My answer: A. Nicotinic");
    expect(text).toContain("Result: Incorrect (0 of 1 points)");
    expect(text).toContain("Correct answer: Muscarinic");
    expect(text).toContain("- Answer: Atropine is an antimuscarinic.");
    expect(text).toContain("EXPLANATION GIVEN\nIt competes with acetylcholine");
  });

  it("a calculation keeps the number and unit she typed, and says a picture was left out", () => {
    const text = questionText({
      question: {
        ...base,
        type: "calculation",
        prompt: "What loading dose gives 8 mg/L in a 70 kg patient?",
        unitChoices: ["mg"],
        allowFractions: false,
        image: { pageId: "p1" },
      },
      answer: { type: "calculation", response: "392", unit: "mg" },
    });
    expect(text).toContain("My answer: 392 mg");
    expect(text).toContain("shows a picture, which is not copied");
  });

  it("fill in the blank, matching and a case with parts", () => {
    expect(
      questionText({
        question: {
          ...base,
          type: "fill_blank",
          text: "ACh acts on {{1}} receptors.",
          blanks: [{ width: 8 }],
        },
        answer: { type: "fill_blank", blanks: ["muscarinic"] },
      }),
    ).toMatch(/ACh acts on ____\(1\) receptors\.[\s\S]*My answer: \(1\) muscarinic/);

    expect(
      questionText({
        question: {
          ...base,
          type: "matching",
          prompt: "Match the drug to its class.",
          lefts: [{ id: "l1", text: "Atenolol" }],
          rights: ["Beta blocker", "ACE inhibitor"],
        },
        answer: { type: "matching", matches: [{ pairId: "l1", right: "Beta blocker" }] },
      }),
    ).toContain("- Atenolol -> Beta blocker");

    const text = questionText({
      question: {
        ...base,
        type: "case",
        vignette: "A 60 year old man has bradycardia.",
        parts: [choice],
      },
      answer: { type: "case", parts: [{ type: "multiple_choice", optionId: "b" }] },
    });
    expect(text).toContain("A 60 year old man has bradycardia.");
    expect(text).toContain("Part 1 (Multiple choice)");
    expect(text).toContain("My answer: B. Muscarinic");
  });
});
