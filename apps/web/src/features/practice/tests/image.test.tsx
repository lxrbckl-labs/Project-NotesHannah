import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { FillBlank, MultipleChoice } from "../answers";
import type { ServedFillBlank, ServedMultipleChoice } from "../types";
import { shownRatio } from "../ui/QuestionImage";

const mc = (image?: ServedMultipleChoice["image"]): ServedMultipleChoice => ({
  type: "multiple_choice",
  prompt: "Using the table, which dose?",
  options: [
    { id: "a", text: "Ten" },
    { id: "b", text: "Twenty" },
  ],
  ...(image ? { image } : {}),
});

describe("the question's figure", () => {
  test("a question with an image shows it, held in a placeholder until it loads", () => {
    render(
      <MultipleChoice
        question={mc({ pageId: "p1", region: { x: 0.1, y: 0.2, width: 0.5, height: 0.25 } })}
        value={null}
        onChange={() => undefined}
      />,
    );
    const img = screen.getByAltText("Figure for this question");
    expect(img.getAttribute("src")).toContain("p1");
    // Not a highlight region, and outside the prompt.
    expect(img.closest("[data-hl]")).toBeNull();
    // Loading: the button that opens it larger waits for the picture.
    expect(screen.getByRole("button", { name: "Open the figure larger" })).toBeDisabled();
  });

  test("once loaded it can be opened larger; if it fails a short message shows and the options stay", () => {
    const { unmount } = render(
      <MultipleChoice question={mc({ pageId: "p1" })} value={null} onChange={() => undefined} />,
    );
    const img = screen.getByAltText("Figure for this question");
    fireEvent.load(img);
    expect(screen.getByRole("button", { name: "Open the figure larger" })).toBeEnabled();
    unmount();

    render(
      <MultipleChoice question={mc({ pageId: "p2" })} value={null} onChange={() => undefined} />,
    );
    fireEvent.error(screen.getByAltText("Figure for this question"));
    expect(screen.getByTestId("question-image-failed")).toHaveTextContent("could not load");
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  test("a question without an image shows none", () => {
    render(<MultipleChoice question={mc()} value={null} onChange={() => undefined} />);
    expect(screen.queryByAltText("Figure for this question")).toBeNull();
    expect(screen.queryByTestId("question-image")).toBeNull();
  });

  test("fill in the blank shows it too", () => {
    const q: ServedFillBlank = {
      type: "fill_blank",
      text: "The dose is {{1}} mg.",
      blanks: [{ width: 4 }],
      image: { pageId: "p3" },
    } as ServedFillBlank;
    render(<FillBlank question={q} value={null} onChange={() => undefined} />);
    expect(screen.getByAltText("Figure for this question")).toBeInTheDocument();
  });

  test("the frame takes the shape of the region on the page", () => {
    expect(shownRatio({ width: 1000, height: 500 })).toBe(2);
    expect(shownRatio({ width: 1000, height: 500 }, { x: 0, y: 0, width: 0.5, height: 0.5 })).toBe(
      2,
    );
    expect(shownRatio({ width: 800, height: 600 }, { x: 0, y: 0, width: 0.5, height: 1 })).toBe(
      (0.5 * 800) / 600,
    );
    expect(shownRatio({ width: 0, height: 0 })).toBeCloseTo(4 / 3);
  });
});
