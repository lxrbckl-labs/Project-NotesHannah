import { Navigate, useParams } from "react-router";

/**
 * `/question/:id`: a practice question has no page of its own, so it opens in Practice as a session
 * of that one question, ready to answer. (It used to open the lecture the question belongs to, which
 * from that lecture's own question block went nowhere.)
 */
export function QuestionRedirect() {
  const { questionId = "" } = useParams();
  return <Navigate to={`/practice?question=${encodeURIComponent(questionId)}`} replace />;
}
