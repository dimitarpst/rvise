import { db } from "./db";

/** Thrown for things the caller did wrong. The message is safe to show. */
export class Refused extends Error {}

export type Via = "mcp" | "panel" | "web";

const SECRET_KEYS = new Set(["planted", "secret"]);
const forLog = (value: unknown) =>
  value === undefined ? null : JSON.stringify(value, (k, v) => (SECRET_KEYS.has(k) ? undefined : v)).slice(0, 4000);

/** Runs one action and writes it to the step log, whether it worked or not. */
export async function step<T>(via: Via, action: string, ctx: { learner?: string; exerciseId?: string; input?: unknown }, run: () => T | Promise<T>): Promise<T> {
  const started = Date.now();
  const write = (ok: boolean, output: unknown) => {
    try {
      db().prepare("INSERT INTO steps (at, via, action, learner, exercise_id, input, output, ok, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(started, via, action, ctx.learner ?? null, ctx.exerciseId ?? null, forLog(ctx.input), forLog(output), ok ? 1 : 0, Date.now() - started);
    } catch (e) {
      console.error("step log failed", e);
    }
  };
  try {
    const out = await run();
    write(true, out);
    return out;
  } catch (e) {
    write(false, { error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}
