"use server";

import type { Graph } from "@/core/graph";
import { explain, listCourses, loadExercise, nextExercise, Refused, startPractice, submitFix, submitReflection } from "@/core/service";

// The website's doors into the same functions the MCP tools call.

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function guard<T>(run: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong on the server. Try again." };
  }
}

/** Opens the learner's next exercise, making a new anonymous learner when there is no code yet. A concept can be asked for by id. */
export async function openExercise(learnerCode: string | null, conceptId?: string, courseId?: string) {
  return guard(async () => {
    const course = courseId ?? (await listCourses("web"))[0].courseId;
    let code = learnerCode;
    if (code) {
      try {
        await startPractice("web", course, code);
      } catch (e) {
        // A code this server has never seen (a wiped database, say) just starts a new learner.
        if (!(e instanceof Refused)) throw e;
        code = null;
      }
    }
    code ??= (await startPractice("web", course)).learnerCode;
    return nextExercise("web", code, course, conceptId);
  });
}

export async function loadAction(exerciseId: string) {
  return guard(() => loadExercise("web", exerciseId));
}

export async function submitAction(exerciseId: string, learnerCode: string, graph: Graph | { pick: string }) {
  return guard(() => submitFix("web", exerciseId, learnerCode, graph));
}

export async function reflectAction(exerciseId: string, learnerCode: string, text: string) {
  return guard(() => submitReflection("web", exerciseId, learnerCode, text));
}

export async function nextAction(learnerCode: string, courseId: string) {
  return guard(() => nextExercise("web", learnerCode, courseId));
}

export async function explainAction(exerciseId: string, learnerCode: string, question: string) {
  return guard(() => explain("web", exerciseId, learnerCode, question));
}
