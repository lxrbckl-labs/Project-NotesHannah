/** Exam planner shapes (M1 to M4). The server holds exams; the app shows them. */

import type { QuestionMix, QuestionType } from "../practice/types";

export interface ExamInput {
  /** The course the exam belongs to, e.g. "Cardiovascular Pharmacology". Exams are grouped by it. */
  course: string;
  title: string;
  /** The course chosen from the library, when the store can list them (see `listCourses`). */
  courseId?: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** The lectures and folders the exam covers. A folder covers everything inside it. */
  nodeIds: string[];
}

export interface Exam extends ExamInput {
  id: string;
  createdAt: string;
}

/** One covered lecture or folder, resolved for display. */
export interface CoverageNode {
  id: string;
  title: string;
  /** "Cardiovascular Pharmacology / Lecture 7", for the picker and tooltips. */
  path: string;
  /** Questions available under it. */
  questionCount: number;
}

/** How much of an exam's material she has reviewed. Never a grade: a plain account of what is done. */
export interface ExamProgress {
  questionCount: number;
  /** Different questions she has attempted at least once. */
  attempted: number;
  /** Share of attempts answered correctly, null until she has attempted something. */
  accuracy: number | null;
  /** Missed questions of this exam still in the notebook. */
  inNotebook: number;
  /** Flashcards of this exam due today. */
  dueCards: number;
}

/** The practice exam she started and has not finished. */
export interface ExamInProgress {
  sessionId: string;
  total: number;
  answered: number;
  startedAt: string;
}

/** A saved setup of a class: how many questions of each type a practice exam asks. */
export interface ExamSetup {
  id: string;
  name: string;
  mix: QuestionMix;
}

export interface ExamSummary extends Exam {
  /** The practice exam of it she can continue, if she left one unfinished. */
  inProgress?: ExamInProgress | null;
  /** Whole days from today to the exam (0 = today, negative = it has passed). */
  daysRemaining: number;
  coverage: CoverageNode[];
  progress: ExamProgress;
}

/** What the shell's node picker returns. */
export interface PickedNode {
  id: string;
  title: string;
  path: string;
}

/**
 * Provided by the shell: opens its lecture/folder picker (preselecting `selected`) and
 * resolves with the chosen nodes, or null when she cancels.
 */
export type PickNodes = (options: {
  selected: readonly string[];
  title?: string;
  /** "coverage" (default): lectures and folders. "places": courses, folders, lectures, documents. */
  pick?: "coverage" | "places";
  /** Let her confirm with nothing chosen (to clear a choice). */
  allowNone?: boolean;
}) => Promise<PickedNode[] | null>;

/** A course of her library, with the term it is in, for the form's chooser. */
export interface CourseOption {
  id: string;
  name: string;
  term: string;
}

export interface ExamsApi {
  /**
   * The courses of her library by term, for choosing where a new exam belongs. A store without it
   * leaves the form with a typed course name.
   */
  listCourses?(): Promise<CourseOption[]>;
  listExams(): Promise<ExamSummary[]>;
  createExam(input: ExamInput): Promise<ExamSummary>;
  updateExam(id: string, patch: Partial<ExamInput>): Promise<ExamSummary>;
  deleteExam(id: string): Promise<void>;
  examProgress(id: string): Promise<ExamProgress>;
  /** How many questions of each type the exam's material has. */
  examCounts(id: string): Promise<Record<QuestionType, number>>;
  /** The setups saved for the exam's class, usable by every exam of that class. */
  listSetups(examId: string): Promise<ExamSetup[]>;
  /** Save a setup for the exam's class. The same name again replaces the earlier one. */
  saveSetup(examId: string, name: string, mix: QuestionMix): Promise<ExamSetup>;
  deleteSetup(setupId: string): Promise<void>;
}
