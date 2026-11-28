import type { Graph } from "@/core/graph";
import type { loadExercise, nextExercise, submitFix, submitReflection } from "@/core/service";

export type Loaded = Awaited<ReturnType<typeof loadExercise>>;
export type Feedback = Awaited<ReturnType<typeof submitFix>>;
export type ReflectionResult = Awaited<ReturnType<typeof submitReflection>>;
export type Reflected = Extract<ReflectionResult, { accepted: true }>;
export type Opened = Awaited<ReturnType<typeof nextExercise>>;

/**
 * What the exercise screen needs from a server. The website fills it with server actions,
 * the chat panel with MCP tool calls, so both run the same screen on the same logic.
 * Each call rejects with an Error whose message can be shown to the student.
 */
export type PlayerApi = {
  load: (exerciseId: string) => Promise<Loaded>;
  submit: (exerciseId: string, learnerCode: string, graph: Graph) => Promise<Feedback>;
  reflect: (exerciseId: string, learnerCode: string, text: string) => Promise<ReflectionResult>;
  /** Opens the next exercise. Null means it was asked for in the chat and opens there, not in this screen. */
  next: (learnerCode: string, courseId: string) => Promise<Opened | null>;
  /**
   * Answers a question about the exercise. Only where there is no assistant to ask: in a chat,
   * the student asks the assistant itself, so the panel has no question box.
   */
  explain?: (exerciseId: string, learnerCode: string, question: string) => Promise<{ answer: string }>;
  /** Tells the assistant in the chat what just happened, where there is one. */
  note?: (text: string) => void;
};
