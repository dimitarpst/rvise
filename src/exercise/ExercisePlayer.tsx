"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Graph } from "@/core/graph";
import type { Feedback, Loaded, PlayerApi, Reflected } from "./api";
import { ExerciseSkeleton } from "./ExerciseSkeleton";
import { GraphCanvas } from "./GraphCanvas";

type Wrong = Extract<Feedback, { correct: false }>;
type Right = Extract<Feedback, { correct: true }>;
/** How one exercise of a lesson went, for the finish screen. */
type Outcome = { title: string; attempts: number; clearReason: boolean };
type Where = { learnerCode: string; courseId: string };

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/**
 * The exercise screen. It starts on the given exercise and moves on by itself when the student continues.
 * With `lesson`, exercises come in short runs: a progress bar on top, and a finish screen after the last one.
 * Without it (inside a chat) there is one exercise per panel, and the next one is asked for in the chat.
 */
export function ExercisePlayer({ api, exerciseId, lesson, homeHref }: { api: PlayerApi; exerciseId: string; lesson?: { length: number }; homeHref?: string }) {
  const [moved, setMoved] = useState<{ from: string; to: string } | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [finished, setFinished] = useState<Where | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = moved?.from === exerciseId ? moved.to : exerciseId;
  const total = lesson?.length ?? 0;

  if (lesson && finished) {
    const firstTry = outcomes.filter((o) => o.attempts === 1).length;
    const again = () => {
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
              <span className={`sx-dot${o.attempts === 1 ? " sx-dot-ok" : ""}`} aria-hidden />
              <span>{o.title}</span>
              <span className="sx-muted">{o.attempts === 1 ? "first try" : `${o.attempts} tries`}{o.clearReason ? "" : " · comes back once more"}</span>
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

  return (
    <Round
      key={id}
      api={api}
      id={id}
      progress={lesson ? { done: outcomes.length, total } : undefined}
      onReflected={(o) => setOutcomes((all) => [...all, o])}
      onNext={(to) => setMoved({ from: exerciseId, to })}
      onFinish={lesson ? (where) => setFinished(where) : undefined}
    />
  );
}

/** One exercise from start to finish: the task, the exercise, feedback, the reflection, and on to the next. */
function Round({ api, id, progress, onReflected, onNext, onFinish }: {
  api: PlayerApi; id: string; progress?: { done: number; total: number };
  onReflected: (o: Outcome) => void; onNext: (exerciseId: string) => void; onFinish?: (where: Where) => void;
}) {
  const [ex, setEx] = useState<Loaded | null>(null);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [tried, setTried] = useState<string[]>([]);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [right, setRight] = useState<Right | null>(null);
  const [done, setDone] = useState<Reflected | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reflection, setReflection] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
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

  if (!ex || (!graph && !ex.statements)) return error ? <div className="sx sx-card sx-loading">{error}</div> : <ExerciseSkeleton />;

  const solved = ex.status === "solved" || !!right;
  const reflected = !!done || (ex.status === "solved" && !!ex.reflection);
  const attempts = done ? ex.attempts : (right?.attempt ?? wrong?.attempt ?? ex.attempts);
  const brokenStep = !solved && wrong?.brokenStep ? wrong.brokenStep.number : null;
  // The exercise that closes a lesson ends on the finish screen instead of opening another.
  const last = !!progress && !!onFinish && progress.done + (reflected ? 0 : 1) >= progress.total;
  const changed = ex.statements ? !!pick : JSON.stringify(graph?.edges) !== JSON.stringify(ex.graph?.edges) || JSON.stringify(graph?.vertices.map((v) => v.value)) !== JSON.stringify(ex.graph?.vertices.map((v) => v.value));

  const check = () =>
    run(async () => {
      const answer = ex.statements ? (pick ? { pick } : null) : graph;
      if (!answer) return;
      const result = await api.submit(ex.exerciseId, ex.learnerCode, answer);
      if (!result.correct && pick) {
        setTried((t) => [...t, pick]);
        setPick(null);
      }
      if (result.correct) {
        setRight(result);
        setWrong(null);
        api.note?.(`The student ${ex.statements ? "found the false sentence" : "fixed the diagram"} on attempt ${result.attempt} (${ex.concept.title}). They are now writing their one-sentence reflection in the panel.`);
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
    run(async () => {
      const result = await api.reflect(ex.exerciseId, ex.learnerCode, reflection);
      setDone(result);
      onReflected({ title: ex.concept.title, attempts: right?.attempt ?? ex.attempts, clearReason: result.clearReason });
      api.note?.(`The student wrote their reflection: "${reflection.trim()}".${result.clearReason ? "" : " It gave no clear reason, so the same idea comes back once more."} Feedback shown: ${result.feedback} Next up: ${result.next.title}, level ${result.next.level}.`);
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
      (r) => setAnswer(r.answer),
      (err) => setError(message(err)),
    ).finally(() => setAsking(false));
  };

  const at = progress ? Math.min(progress.total, progress.done + (reflected ? 0 : 1)) : 0;
  const state = reflected ? "done" : solved ? "right" : wrong ? "wrong" : "idle";

  return (
    <div className={`sx sx-card sx-player${progress ? " sx-lesson" : ""}`}>
      {progress && (
        <div className="sx-track" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} aria-label={`Exercise ${at} of ${progress.total}`}>
          {Array.from({ length: progress.total }, (_, i) => (
            <i key={i} className={i < progress.done ? "sx-seg-done" : i === progress.done && !reflected ? "sx-seg-now" : undefined} />
          ))}
        </div>
      )}

      <header className="sx-head">
        <p className="sx-eyebrow">{ex.concept.title}</p>
        <span className="sx-level" title={`Level ${ex.level} of 3`} aria-label={`Level ${ex.level} of 3`}>
          {[1, 2, 3].map((n) => <i key={n} className={n <= ex.level ? "sx-fill" : undefined} />)}
        </span>
      </header>
      <h2 className="sx-prompt">{ex.task}</h2>

      {ex.statements && (
        <ul className="sx-statements">
          {ex.statements.map((st, i) => {
            const out = tried.includes(st.id);
            const found = solved && pick === st.id;
            return (
              <li key={st.id}>
                <button type="button" disabled={solved || out || busy} aria-pressed={pick === st.id}
                  className={`sx-statement${pick === st.id ? " sx-picked" : ""}${out ? " sx-tried" : ""}${found ? " sx-found" : ""}`}
                  onClick={() => setPick(pick === st.id ? null : st.id)}>
                  <span className="sx-letter">{String.fromCharCode(65 + i)}</span>
                  <span>{st.text}</span>
                  {out && <span className="sx-muted">as in the lecture</span>}
                </button>
              </li>
            );
          })}
        </ul>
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

      {!solved && (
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
          <button type="submit" className="sx-chip" disabled={asking || !question.trim()}>{asking ? "…" : "Ask"}</button>
          {answer && <p className="sx-answer">{answer}</p>}
        </form>
      )}

      {error && <p className="sx-error" role="alert">{error}</p>}

      {/* The bar at the bottom: one button, and the feedback slides up into it. */}
      <div className={`sx-foot sx-foot-${state}`} key={state}>
        {state === "wrong" && wrong && (
          <div className="sx-verdict" role="status">
            <b>{ex.statements ? "Not that one." : "Not yet."}</b>
            <p>{wrong.hint}</p>
          </div>
        )}

        {(state === "idle" || state === "wrong") && (
          <div className="sx-foot-row">
            {!ex.statements && changed ? <button type="button" className="sx-link" disabled={busy} onClick={() => setGraph(ex.graph)}>Start over</button> : <span />}
            <button type="button" className="sx-button sx-button-big" disabled={busy || (ex.statements ? !pick : false)} onClick={check}>
              {busy ? "Checking…" : state === "wrong" ? "Check again" : "Check"}
            </button>
          </div>
        )}

        {state === "right" && (
          <form onSubmit={saveReflection}>
            <div className="sx-verdict" role="status">
              <b>{attempts > 1 ? `Correct, on try ${attempts}.` : "Correct, first try."}</b>
              {right && <p>{right.whatWasWrong}</p>}
              <label htmlFor={`r-${ex.exerciseId}`}>
                {ex.statements ? "In your own words: what should it say, and why?" : ex.kind === "flow" ? "In your own words: why does that step lead to the other?" : "In your own words: why was it wrong?"}
              </label>
              <textarea id={`r-${ex.exerciseId}`} rows={2} maxLength={600} value={reflection} onChange={(e) => setReflection(e.target.value)}
                placeholder="One sentence is enough" />
            </div>
            <div className="sx-foot-row">
              <span className="sx-muted">Saying why is what makes it stick.</span>
              <button type="submit" className="sx-button sx-button-big" disabled={busy || !reflection.trim()}>{busy ? "Saving…" : "Continue"}</button>
            </div>
          </form>
        )}

        {state === "done" && (
          <>
            <div className="sx-verdict" role="status">
              <b>{done && !done.clearReason ? "Fixed, but the reason isn't clear yet." : "Done."}</b>
              <p className="sx-quote">{done ? reflection.trim() : ex.reflection}</p>
              <p>{done ? done.feedback : ex.reflectionFeedback}</p>
            </div>
            {handedOn ? (
              <p className="sx-muted">Asked for in the chat. The next exercise opens below.</p>
            ) : (
              <div className="sx-foot-row">
                <span className="sx-muted">{last ? "That was the last one of this lesson." : done ? `Next: ${done.next.title}` : ""}</span>
                <button type="button" className="sx-button sx-button-big" disabled={busy} onClick={openNext}>{busy ? "Opening…" : last ? "Finish" : "Continue"}</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
