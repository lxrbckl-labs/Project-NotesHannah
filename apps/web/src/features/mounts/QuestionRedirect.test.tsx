import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { expect, it } from "vitest";
import { QuestionRedirect } from "./QuestionRedirect";

function Where() {
  const at = useLocation();
  return <p data-testid="at">{at.pathname + at.search}</p>;
}

it("a question link opens the question in Practice, ready to answer", () => {
  const { getByTestId } = render(
    <MemoryRouter initialEntries={["/question/qst_1"]}>
      <Routes>
        <Route path="/question/:questionId" element={<QuestionRedirect />} />
        <Route path="/practice" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(getByTestId("at")).toHaveTextContent("/practice?question=qst_1");
});
