// What a line of the step log may show to someone who isn't the learner. A learner code opens that
// learner's progress, and an exercise id leads to the code, so neither is shown whole; what people typed
// (their reason, their question, their name, a join code) isn't shown at all.

const TYPED = "text|question|reflection|query|name|email|code|password";

/** A stored input or output of a step, with everything that identifies or quotes a person taken out. */
export function scrub(stored: string | null): string {
  if (!stored) return "";
  return stored
    // What someone typed, also when the stored line was cut off inside it.
    .replace(new RegExp(`"(${TYPED})":"(?:[^"\\\\]|\\\\.)*"?`, "g"), '"$1":"…"')
    // Exercise and account ids. Before the codes: the middle of an id reads like one.
    .replace(/\b([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, "$1…")
    // Learner codes: three groups of four.
    .replace(/\b([a-z0-9]{4})-[a-z0-9]{4}-[a-z0-9]{4}\b/g, "$1-…")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "…@…");
}
