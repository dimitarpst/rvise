"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Graph } from "@/core/graph";
import type { Feedback, Loaded, PlayerApi, Reflected } from "./api";
import { ExerciseSkeleton } from "./ExerciseSkeleton";
import { GraphCanvas } from "./GraphCanvas";
import { Spot } from "./Spot";

type Wrong = Extract<Feedback, { correct: false }>;
type Right = Extract<Feedback, { correct: true }>;
/** How one exercise of a lesson went, for the finish screen. */
type Outcome = { title: string; attempts: number; clearReason: boolean; shown?: boolean; id?: string };
/** Which part a tapped exercise had changed, known once it is over. */
type Answer = NonNullable<Loaded["answer"]>;
type Where = { learnerCode: string; courseId: string };

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/**
 * The exercise screen. It starts on the given exercise and moves on by itself when the student continues.
 * With `lesson`, exercises come in short runs: a progress bar on top, and a finish screen after the last one.
 * Without it (inside a chat) there is one exercise per panel, and the next one is asked for in the chat.
 */
const LEVELS = ["", "Easy", "Medium", "Hard"];
/** The headline after the student's reason has been judged. */
const VERDICTS = { yes: "That's the reason", maybe: "Partly right", no: "Not quite the reason", idk: "Here's why" } as const;

/** Where a lesson's progress is kept between visits. */
const stored = (key: string | undefined): Outcome[] => {
  if (!key || typeof window === "undefined") return [];
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]") as Outcome[];
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

export function ExercisePlayer({ api, exerciseId, lesson, homeHref }: { api: PlayerApi; exerciseId: string; lesson?: { length: number; key?: string }; homeHref?: string }) {
  const [moved, setMoved] = useState<{ from: string; to: string } | null>(null);
  const [outcomes, setAll] = useState<Outcome[]>(() => stored(lesson?.key).slice(0, lesson?.length ?? 0));
  const setOutcomes = (next: Outcome[]) => {
    setAll(next);
    try {
      if (lesson?.key) localStorage.setItem(lesson.key, JSON.stringify(next));
    } catch {
      // Storage is full or switched off: the bar just won't survive a reload.
    }
  };
  // A lesson whose last exercise was closed before the page was reloaded comes back on its finish screen
  // ("reloaded"), not on one exercise more than the lesson has.
  const [finished, setFinished] = useState<Where | "reloaded" | null>(() => (lesson && stored(lesson.key).length >= lesson.length ? "reloaded" : null));
  // An earlier exercise of this lesson that the student went back to look at.
  const [peek, setPeek] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = moved?.from === exerciseId ? moved.to : exerciseId;
  const total = lesson?.length ?? 0;

  if (lesson && finished) {
    const firstTry = outcomes.filter((o) => o.attempts === 1).length;
    const again = () => {
      // After a reload the next exercise is already open: it is the one this screen was started on.
      if (finished === "reloaded") {
        setOutcomes([]);
        setFinished(null);
        return;
      }
      setBusy(true);
      setError(null);
      api.next(finished.learnerCode, finished.courseId).then(
        (opened) => {
          if (!opened) return;
          setOutcomes([]);
          setFinished(null);
          setMoved({ from: exerciseId, to: opened.exerciseId });
        },
        (e) => setError(message(e)),
      ).finally(() => setBusy(false));
    };
    return (
      <div className="sx sx-card sx-finish">
        <p className="sx-eyebrow">Lesson complete</p>
        <h2>{firstTry === outcomes.length ? "Every one on the first try." : `${firstTry} of ${outcomes.length} on the first try.`}</h2>
        <ul className="sx-outcomes">
          {outcomes.map((o, i) => (
            <li key={i}>
              <span className={`sx-dot${o.attempts === 1 ? " sx-dot-ok" : o.shown ? "" : " sx-dot-again"}`} aria-hidden />
              <span>{o.title}</span>
              <span className="sx-muted">{o.shown ? "shown to you" : o.attempts === 1 ? "first try" : `${o.attempts} tries`}{o.clearReason ? "" : " · comes back later"}</span>
            </li>
          ))}
        </ul>
        {error && <p className="sx-error" role="alert">{error}</p>}
        <div className="sx-foot">
          <div className="sx-foot-row">
            {homeHref ? <a className="sx-link" href={homeHref}>Back to my courses</a> : <span />}
            <button type="button" className="sx-button sx-button-big" disabled={busy} onClick={again}>{busy ? "Opening…" : "Keep going"}</button>
          </div>
        </div>
      </div>
    );
  }

  const marks = outcomes.map((o) => (o.attempts === 1 ? "first" as const : "again" as const));
  const canPeek = (i: number) => !!outcomes[i]?.id;
  const looking = peek !== null ? outcomes[peek] : undefined;
  if (lesson && looking?.id) {
    return (
      <Round
        key={looking.id}
        api={api}
        id={looking.id}
        progress={{ done: outcomes.length, total, marks, at: peek!, canPeek, onPeek: setPeek }}
        review={() => setPeek(null)}
        onReflected={() => {}}
        onNext={() => {}}
      />
    );
  }

  return (
    <Round
      key={id}
      api={api}
      id={id}
      progress={lesson ? { done: outcomes.length, total, marks, at: null, canPeek, onPeek: setPeek } : undefined}
      onReflected={(o) => setOutcomes([...outcomes, o])}
      onNext={(to) => setMoved({ from: exerciseId, to })}
      onFinish={lesson ? (where) => {
        // The lesson is over: the next visit starts a new one.
        try {
          if (lesson.key) localStorage.removeItem(lesson.key);
        } catch {
          // Nothing to clear.
        }
        setFinished(where);
      } : undefined}
    />
  );
}

/** One exercise from start to finish: the task, the exercise, feedback, the reflection, and on to the next. */
function Round({ api, id, progress, review, onReflected, onNext, onFinish }: {
  api: PlayerApi; id: string;
  /** `at` is the earlier exercise being looked at again, if any. */
  progress?: { done: number; total: number; marks: ("first" | "again")[]; at: number | null; canPeek: (i: number) => boolean; onPeek: (i: number | null) => void };
  /** Set when this is an earlier exercise shown again: goes back to where the student was. */
  review?: () => void;
  onReflected: (o: Outcome) => void; onNext: (exerciseId: string) => void; onFinish?: (where: Where) => void;
}) {
  const [ex, setEx] = useState<Loaded | null>(null);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [tried, setTried] = useState<string[]>([]);
  const [look, setLook] = useState<string[]>([]);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [right, setRight] = useState<Right | null>(null);
  const [done, setDone] = useState<Reflected | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reflection, setReflection] = useState("");
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [handedOn, setHandedOn] = useState(false);
  const [checklist, setChecklist] = useState(false);

  useEffect(() => {
    let live = true;
    api.load(id).then(
      (loaded) => {
        if (!live) return;
        setEx(loaded);
        setGraph(loaded.lastSubmitted ?? loaded.graph);
        setTried(loaded.tried);
        setLook(loaded.look);
        setAnswer(loaded.answer);
      },
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, [api, id]);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }, []);

  if (!ex || (!graph && !ex.statements && !ex.spot)) return error ? <div className="sx sx-card sx-loading">{error}</div> : <ExerciseSkeleton />;

  // Sentences, charts, groups and code are answered by tapping the part itself; there is no Check button.
  const taps = !!ex.statements || !!ex.spot;
  const solved = ex.status === "solved" || !!right;
  // A tapped exercise missed twice ends with the answer shown. No reason is asked for after that.
  const shown = ex.status === "shown" || !!wrong?.shown;
  const reflected = shown || !!done || (ex.status === "solved" && !ex.needsReflection);
  const attempts = done ? ex.attempts : (right?.attempt ?? wrong?.attempt ?? ex.attempts);
  const brokenStep = !solved && wrong?.brokenStep ? wrong.brokenStep.number : null;
  // The exercise that closes a lesson ends on the finish screen instead of opening another.
  const last = !review && !!progress && !!onFinish && progress.done + (reflected ? 0 : 1) >= progress.total;
  const changed = JSON.stringify(graph?.edges) !== JSON.stringify(ex.graph?.edges) || JSON.stringify(graph?.vertices.map((v) => v.value)) !== JSON.stringify(ex.graph?.vertices.map((v) => v.value));

  const check = (pick?: string) =>
    run(async () => {
      const given = pick ? { pick } : graph;
      if (!given) return;
      const result = await api.submit(ex.exerciseId, ex.learnerCode, given);
      if (!result.correct && pick) {
        setTried((t) => [...t, pick]);
        setLook(result.look);
      }
      if (result.correct) {
        setRight(result);
        setWrong(null);
        if (pick) setAnswer({ id: pick, whatWasWrong: result.whatWasWrong, fix: result.fix });
        api.note?.(`The student ${taps ? "found what was changed" : "fixed the diagram"} on attempt ${result.attempt} (${ex.concept.title}). They are now writing their one-sentence reflection in the panel.`);
      } else if (result.shown) {
        setWrong(result);
        setAnswer(result.shown);
        onReflected({ title: ex.concept.title, attempts: result.attempt, clearReason: false, shown: true, id: ex.exerciseId });
        api.note?.(`The student missed twice on "${ex.concept.title}", so the panel showed the answer: ${result.shown.whatWasWrong} The same idea comes back later.`);
      } else {
        setWrong(result);
        // A wrong attempt opens the checklist, with the step that broke marked.
        setChecklist(true);
        api.note?.(
          `Attempt ${result.attempt} on "${ex.concept.title}" was not right. ${result.brokenStep ? `Step ${result.brokenStep.number} of the reasoning broke: ${result.brokenStep.text}` : ""} The panel showed this hint: ${result.hint}`,
        );
      }
    });

  const saveReflection = (e: FormEvent) => {
    e.preventDefault();
    if (!reflection.trim()) return;
    // Text that isn't an answer comes back as an error, and the box stays open for a real one.
    run(async () => {
      const result = await api.reflect(ex.exerciseId, ex.learnerCode, reflection);
      onReflected({ title: ex.concept.title, attempts: right?.attempt ?? ex.attempts, clearReason: result.clearReason, id: ex.exerciseId });
      setDone(result);
      api.note?.(`The student wrote their reflection: "${reflection.trim()}".${result.clearReason ? "" : " It wasn't the reason, so the same idea comes back later."} Feedback shown: ${result.feedback} Next up: ${result.next.title}, level ${result.next.level}.`);
    });
  };

  const openNext = () => {
    if (last && onFinish) return onFinish({ learnerCode: ex.learnerCode, courseId: ex.courseId });
    return run(async () => {
      const opened = await api.next(ex.learnerCode, ex.courseId);
      if (!opened) {
        setHandedOn(true);
        return;
      }
      api.note?.(`The panel opened the next exercise: "${opened.concept.title}", level ${opened.level}, exerciseId ${opened.exerciseId}. ${opened.why}`);
      onNext(opened.exerciseId);
    });
  };

  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !api.explain) return;
    setAsking(true);
    setError(null);
    api.explain(ex.exerciseId, ex.learnerCode, question).then(
      (r) => setReply(r.answer),
      (err) => setError(message(err)),
    ).finally(() => setAsking(false));
  };

  const at = progress ? Math.min(progress.total, progress.done + (reflected ? 0 : 1)) : 0;
  const state = shown ? "shown" : reflected ? "done" : solved ? "right" : wrong ? "wrong" : "idle";

  return (
    <div className={`sx sx-card sx-player${progress ? " sx-lesson" : ""}`}>
      {progress && (
        <div className="sx-track" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} aria-label={`Exercise ${at} of ${progress.total}`}>
          {Array.from({ length: progress.total }, (_, i) => {
            const now = progress.at === null ? i === progress.done && !reflected : i === progress.at;
            const cls = `${i < progress.done ? `sx-seg-done sx-seg-${progress.marks[i]}` : ""}${now ? " sx-seg-now" : ""}`;
            if (i < progress.done && progress.canPeek(i)) {
              return <i key={i} role="button" tabIndex={0} title="Look at this one again" className={`${cls} sx-seg-link`}
                onClick={() => progress.onPeek(i === progress.at ? null : i)} onKeyDown={(e) => e.key === "Enter" && progress.onPeek(i === progress.at ? null : i)} />;
            }
            // The exercise the student is on: from a look back, it leads back here.
            if (i === progress.done && progress.at !== null) {
              return <i key={i} role="button" tabIndex={0} title="Back to where you were" className={`${cls} sx-seg-link sx-seg-here`}
                onClick={() => progress.onPeek(null)} onKeyDown={(e) => e.key === "Enter" && progress.onPeek(null)} />;
            }
            return <i key={i} className={cls || undefined} />;
          })}
        </div>
      )}

      <header className="sx-head">
        <p className="sx-eyebrow">{ex.concept.title}{!ex.reviewed && <span className="sx-tag" title="Made from your own material. No lecturer has checked these exercises.">Not reviewed</span>}</p>
        <span className={`sx-level sx-level-${ex.level}`} title={LEVELS[ex.level]} aria-label={`Difficulty: ${LEVELS[ex.level]}`}>
          {Array.from({ length: ex.level }, (_, n) => <i key={n} />)}
        </span>
      </header>
      <h2 className="sx-prompt">{ex.task}</h2>

      {ex.statements && (
        <ul className="sx-statements">
          {ex.statements.map((st, i) => {
            const out = tried.includes(st.id);
            const found = answer?.id === st.id;
            return (
              <li key={st.id}>
                <button type="button" disabled={solved || shown || out || busy}
                  className={`sx-statement${out ? " sx-tried" : ""}${found ? " sx-found" : ""}`}
                  onClick={() => check(st.id)}>
                  <span className="sx-letter">{String.fromCharCode(65 + i)}</span>
                  <span>{st.text}</span>
                  {out && !found && <span className="sx-muted">as in the lecture</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {ex.spot && (
        <div className="sx-spot">
          {/* The part is marked as found at once; how it reads when put right appears with the reason, not before. */}
          <Spot view={ex.spot} tried={tried} look={look} answer={answer && !reflected ? { ...answer, fix: null } : answer} busy={busy} onTap={check} />
        </div>
      )}

      {graph && (
        <div className={`sx-stage${ex.reference ? " sx-stage-two" : ""}${solved ? " sx-stage-ok" : ""}`}>
          {ex.reference && (
            <figure className="sx-reference">
              <figcaption>{ex.referenceTitle ?? "Given"}</figcaption>
              <GraphCanvas graph={ex.reference} label={`The given graph ${ex.referenceTitle ?? ""}`} small />
            </figure>
          )}
          <figure className="sx-work">
            {ex.reference && <figcaption>{ex.title}</figcaption>}
            <GraphCanvas graph={graph} label={`${ex.title}, the diagram to repair`} edits={ex.edits} onChange={solved ? undefined : setGraph} />
          </figure>
        </div>
      )}

      {!solved && !shown && (
        <div className="sx-help">
          {ex.kind === "diagram" && (
            <button type="button" className="sx-link" aria-expanded={checklist} onClick={() => setChecklist(!checklist)}>
              {checklist ? "Hide the checklist" : "Show the checklist"}
            </button>
          )}
          {api.explain && (
            <button type="button" className="sx-link" aria-expanded={askOpen} onClick={() => setAskOpen(!askOpen)}>
              {askOpen ? "Hide the question box" : "Ask a question"}
            </button>
          )}
          <span className="sx-muted sx-source">{ex.concept.source}</span>
        </div>
      )}
      {!solved && ex.kind === "diagram" && checklist && (
        <ol className="sx-steps">
          {ex.steps.map((s, i) => (
            <li key={s} className={brokenStep === i + 1 ? "sx-broken" : undefined}>{s}</li>
          ))}
        </ol>
      )}
      {!solved && api.explain && askOpen && (
        <form className="sx-ask" onSubmit={ask}>
          <input value={question} maxLength={600} autoFocus onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about this exercise" aria-label="Ask about this exercise" />
          <button type="submit" className="sx-chip" disabled={asking || !question.trim()}>Ask</button>
          {asking ? <p className="sx-answer sx-typing" role="status" aria-label="Thinking"><i /><i /><i /></p> : reply && <p className="sx-answer">{reply}</p>}
        </form>
      )}

      {error && <p className="sx-error" role="alert">{error}</p>}

      {/* The bar at the bottom: one button, and the feedback slides up into it. */}
      <div className={`sx-foot sx-foot-${state}${taps ? " sx-foot-taps" : ""}${state === "done" && done ? ` sx-judged-${done.verdict}` : ""}`} key={state}>
        {state === "wrong" && wrong && (
          <div className="sx-verdict" role="status">
            <b>{taps ? "Try once more" : "Not quite"}</b>
            <p>{wrong.hint}</p>
          </div>
        )}

        {state === "idle" && taps && <p className="sx-muted sx-foot-tip">{busy ? "Checking…" : "Tap the one that was changed."}</p>}

        {(state === "idle" || state === "wrong") && !taps && (
          <div className="sx-foot-row">
            {changed ? <button type="button" className="sx-link" disabled={busy} onClick={() => setGraph(ex.graph)}>Start over</button> : <span />}
            <button type="button" className="sx-button sx-button-big" disabled={busy} onClick={() => check()}>
              {busy ? "Checking…" : state === "wrong" ? "Check again" : "Check"}
            </button>
          </div>
        )}

        {state === "shown" && (
          <>
            <div className="sx-verdict" role="status">
              <b>Keep learning</b>
              {answer && <p>{answer.whatWasWrong}</p>}
              <p className="sx-muted">This idea comes back later.</p>
            </div>
            {handedOn ? (
              <p className="sx-muted">Asked for in the chat. The next exercise opens below.</p>
            ) : (
              <div className="sx-foot-row">
                <span />
                {review
                  ? <button type="button" className="sx-button sx-button-big" onClick={review}>Back</button>
                  : <button type="button" className="sx-button sx-button-big" disabled={busy} onClick={openNext}>{busy ? "Opening…" : last ? "Finish" : "Continue"}</button>}
              </div>
            )}
          </>
        )}

        {state === "right" && (
          <form onSubmit={saveReflection}>
            <div className="sx-verdict" role="status">
              {/* What the lecture has there is the reason being asked for: it is shown once the student has given theirs. */}
              <b>Correct{attempts > 1 ? "" : ", first try"}</b>
              <textarea id={`r-${ex.exerciseId}`} rows={1} maxLength={600} value={reflection} onChange={(e) => setReflection(e.target.value)}
                onKeyDown={(e) => {
                  // Enter sends it; Shift+Enter is a new line.
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                autoFocus disabled={busy} aria-label="Why was it wrong?" placeholder="Why was it wrong? One line" />
            </div>
            <div className="sx-foot-row">
              {busy ? <span className="sx-typing" role="status" aria-label="Reading your answer"><i /><i /><i /></span> : <span className="sx-muted">Not sure? &ldquo;I don&rsquo;t know&rdquo; is an answer too.</span>}
              <button type="submit" className="sx-button sx-button-big" disabled={busy || !reflection.trim()}>Continue</button>
            </div>
          </form>
        )}

        {state === "done" && (
          <>
            <div className="sx-verdict" role="status">
              <b>{done ? VERDICTS[done.verdict] : "Correct"}</b>
              {(done ? done.feedback : ex.reflectionFeedback) && <p>{done ? done.feedback : ex.reflectionFeedback}</p>}
              {(answer ?? right) && <p className="sx-muted">{(answer ?? right)!.whatWasWrong}</p>}
              {done && !done.clearReason && <p className="sx-muted">This idea comes back later.</p>}
            </div>
            {handedOn ? (
              <p className="sx-muted">Asked for in the chat. The next exercise opens below.</p>
            ) : (
              <div className="sx-foot-row">
                <span />
                {review
                  ? <button type="button" className="sx-button sx-button-big" onClick={review}>Back</button>
                  : <button type="button" className="sx-button sx-button-big" disabled={busy} onClick={openNext}>{busy ? "Opening…" : last ? "Finish" : "Continue"}</button>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
