import { randomUUID } from "node:crypto";
import { NodeId, practice } from "@notes/schema";
import { z } from "zod";
import type { Db } from "../../db/client.js";
import type { AuthContext } from "../../http/auth-context.js";
import type { ServerDeps } from "../../http/deps.js";
import { AppError } from "../../http/errors.js";
import { loadTree } from "../practice/tree.js";

/**
 * Saved exam setups: how many questions of each type a practice exam asks ("30 multiple choice,
 * 2 cases"), kept for a course so each of its exams can be practised in the shape of the real one.
 */

export const SaveSetupInput = z.strictObject({
  courseId: NodeId,
  name: z.string().trim().min(1, "name must not be empty").max(60),
  mix: practice.QuestionMix.refine(
    (m) => {
      const total = practice.mixTotal(m);
      return total >= 1 && total <= 100;
    },
    { error: "mix must ask for 1 to 100 questions in all." },
  ),
});
export type SaveSetupInput = z.input<typeof SaveSetupInput>;

export interface ExamSetupView {
  id: string;
  courseId: string;
  name: string;
  mix: practice.QuestionMix;
  updatedAt: string;
}

interface Row {
  id: string;
  course_node_id: string;
  name: string;
  mix: string;
  updated_at: string;
}

const EXAMPLE = { courseId: "nod_...", name: "Midterm", mix: { multiple_choice: 30, case: 2 } };

export function createExamSetups(deps: Pick<ServerDeps, "db" | "now">) {
  const db: Db = deps.db;
  const view = (r: Row): ExamSetupView => ({
    id: r.id,
    courseId: r.course_node_id,
    name: r.name,
    mix: JSON.parse(r.mix) as practice.QuestionMix,
    updatedAt: r.updated_at,
  });

  function assertWrite(auth: AuthContext): void {
    if (auth.scope !== "write") {
      throw new AppError("read_only_key", "This API key is read-only.", {
        hint: "Create a read-write key in Settings to make changes.",
      });
    }
  }

  /** The setups of one course, by name. */
  function list(auth: AuthContext, courseId: string): { items: ExamSetupView[] } {
    const rows = db
      .prepare(
        `SELECT id, course_node_id, name, mix, updated_at FROM exam_setups
         WHERE user_id = ? AND course_node_id = ? ORDER BY name COLLATE NOCASE`,
      )
      .all(auth.userId, courseId) as Row[];
    return { items: rows.map(view) };
  }

  /** Save a setup for a course. The same name again replaces the earlier one. */
  function save(auth: AuthContext, rawInput: unknown): ExamSetupView {
    assertWrite(auth);
    const parsed = SaveSetupInput.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError("invalid_input", "The request is not valid.", {
        hint: parsed.error.issues
          .map((i) => `${i.path.join(".") || "(body)"}: ${i.message}`)
          .join("; "),
        example: EXAMPLE,
      });
    }
    const input = parsed.data;
    const course = loadTree(db, auth.userId).nodes.get(input.courseId);
    if (!course || course.kind !== "course") {
      throw new AppError("not_found", "No such course.", {
        hint: "courseId must be a course of hers; an exam's courseId is one.",
        example: EXAMPLE,
      });
    }
    // Only the types asked for are kept.
    const mix = Object.fromEntries(Object.entries(input.mix).filter(([, n]) => (n ?? 0) > 0));
    const now = new Date(deps.now()).toISOString();
    db.prepare(
      `INSERT INTO exam_setups (id, user_id, course_node_id, name, mix, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, course_node_id, name)
       DO UPDATE SET mix = excluded.mix, updated_at = excluded.updated_at`,
    ).run(
      `set_${randomUUID()}`,
      auth.userId,
      input.courseId,
      input.name,
      JSON.stringify(mix),
      now,
      now,
    );
    const row = db
      .prepare(
        `SELECT id, course_node_id, name, mix, updated_at FROM exam_setups
         WHERE user_id = ? AND course_node_id = ? AND name = ?`,
      )
      .get(auth.userId, input.courseId, input.name) as Row;
    return view(row);
  }

  /** Remove a saved setup. Exams and sessions already started are not affected. */
  function remove(auth: AuthContext, id: string): void {
    assertWrite(auth);
    const done = db
      .prepare("DELETE FROM exam_setups WHERE user_id = ? AND id = ?")
      .run(auth.userId, id);
    if (done.changes === 0) {
      throw new AppError("not_found", "No such saved setup.", {
        hint: "List a course's setups with GET /api/exams/setups?courseId=nod_...",
      });
    }
  }

  return { list, save, remove };
}
export type ExamSetups = ReturnType<typeof createExamSetups>;
