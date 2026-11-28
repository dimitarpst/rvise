"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Graph } from "@/core/graph";
import type { Feedback, Loaded, PlayerApi, Reflected } from "./api";
import { GraphCanvas } from "./GraphCanvas";

type Wrong = Extract<Feedback, { correct: false }>;
type Right = Extract<Feedback, { correct: true }>;

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/** The exercise screen. It starts on the given exercise and moves on by itself when the student asks for the next one. */
export function ExercisePlayer({ api, exerciseId }: { api: PlayerApi; exerciseId: string }) {
  const [moved, setMoved] = useState<{ from: string; to: string } | null>(null);
  const id = moved?.from === exerciseId ? moved.to : exerciseId;
  return <Round key={id} api={api} id={id} onNext={(to) => setMoved({ from: exerciseId, to })} />;
}

/** One exercise from start to finish: the task, the diagram, feedback, the reflection, and what comes next. */
function Round({ api, id, onNext }: { api: PlayerApi; id: string; onNext: (exerciseId: string) => void }) {
  const [ex, setEx] = useState<Loaded | null>(null);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [right, setRight] = useState<Right | null>(null);
  const [done, setDone] = useState<Reflected | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reflection, setReflection] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [sentBack, setSentBack] = useState<string | null>(null);
  const [handedOn, setHandedOn] = useState(false);

  useEffect(() => {
    let live = true;
    api.load(id).then(
      (loaded) => {
        if (!live) return;
        setEx(loaded);
        setGraph(loaded.lastSubmitted ?? loaded.graph);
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

  if (!ex || !graph) return <div className="sx sx-card sx-loading">{error ?? "Loading the exercise…"}</div>;

  const solved = ex.status === "solved" || !!right;
  const reflected = !!done || (ex.status === "solved" && !!ex.reflection);
  const attempts = done ? ex.attempts : (right?.attempt ?? wrong?.attempt ?? ex.attempts);
  const brokenStep = !solved && wrong?.brokenStep ? wrong.brokenStep.number : null;

  const check = () =>
    run(async () => {
      const result = await api.submit(ex.exerciseId, ex.learnerCode, graph);
      if (result.correct) {
        setRight(result);
        setWrong(null);
        api.note?.(`The student fixed the diagram on attempt ${result.attempt} (${ex.concept.title}). They are now writing their one-sentence reflection in the panel.`);
      } else {
        setWrong(result);
        api.note?.(
          `Attempt ${result.attempt} on "${ex.concept.title}" was not right. ${result.brokenStep ? `Step ${result.brokenStep.number} of the reasoning broke: ${result.brokenStep.text}` : ""} The panel showed this hint: ${result.hint}`,
        );
      }
    });

  const saveReflection = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const result = await api.reflect(ex.exerciseId, ex.learnerCode, reflection);
      if (!result.accepted) {
        setSentBack(result.feedback);
        api.note?.(`The student's reflection "${reflection.trim()}" gave no reason, so the panel sent it back with: ${result.feedback}`);
        return;
      }
      setSentBack(null);
      setDone(result);
      api.note?.(`The student wrote their reflection: "${reflection.trim()}". Feedback shown: ${result.feedback} Next up: ${result.next.title}, level ${result.next.level}.`);
    });
  };

  const openNext = () =>
    run(async () => {
      const opened = await api.next(ex.learnerCode, ex.courseId);
      if (!opened) {
        setHandedOn(true);
        return;
      }
      api.note?.(`The panel opened the next exercise: "${opened.concept.title}", level ${opened.level}, exerciseId ${opened.exerciseId}. ${opened.why}`);
      onNext(opened.exerciseId);
    });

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

  return (
    <div className="sx sx-card">
      <header className="sx-head">
        <div>
          <p className="sx-eyebrow">{ex.concept.title}</p>
          <h2>{ex.title}</h2>
        </div>
        <span className="sx-level" title={`Level ${ex.level} of 3`} aria-label={`Level ${ex.level} of 3`}>
          {[1, 2, 3].map((n) => <i key={n} className={n <= ex.level ? "sx-fill" : undefined} />)}
        </span>
      </header>
      <p className="sx-task">{ex.task}</p>

      <div className={`sx-stage${ex.reference ? " sx-stage-two" : ""}`}>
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

      <ol className="sx-steps">
        {ex.steps.map((s, i) => (
          <li key={s} className={brokenStep === i + 1 ? "sx-broken" : undefined}>{s}</li>
        ))}
      </ol>

      {!solved && wrong && (
        <div className="sx-note sx-note-wrong" role="status">
          <b>
            Attempt {wrong.attempt}
            {wrong.brokenStep ? `: step ${wrong.brokenStep.number} didn't hold` : ""}
          </b>
          <p>{wrong.hint}</p>
        </div>
      )}

      {!solved && (
        <div className="sx-actions">
          <button type="button" className="sx-button" disabled={busy} onClick={check}>{busy ? "Checking…" : "Check my fix"}</button>
          <button type="button" className="sx-link" disabled={busy} onClick={() => setGraph(ex.graph)}>Start over</button>
          <span className="sx-muted sx-source">{ex.concept.source}</span>
        </div>
      )}

      {solved && !reflected && (
        <form className="sx-note sx-note-right" onSubmit={saveReflection}>
          <b>Fixed{attempts > 1 ? ` on attempt ${attempts}` : " on the first try"}.</b>
          <label htmlFor={`r-${ex.exerciseId}`}>In one sentence: why was the diagram wrong?</label>
          <textarea id={`r-${ex.exerciseId}`} rows={2} maxLength={600} value={reflection} onChange={(e) => setReflection(e.target.value)} placeholder="It was wrong because…" />
          {sentBack && <p className="sx-back" role="status">{sentBack}</p>}
          <div className="sx-actions">
            <button type="submit" className="sx-button" disabled={busy || reflection.trim().length < 12}>{busy ? "Saving…" : "Save reflection"}</button>
          </div>
        </form>
      )}

      {reflected && (
        <div className="sx-note sx-note-right">
          <b>Done.</b>
          <p className="sx-quote">{done ? reflection.trim() : ex.reflection}</p>
          <p>{done ? done.feedback : ex.reflectionFeedback}</p>
          {right && <p className="sx-muted">{right.whatWasWrong}</p>}
          {done && (
            <ul className="sx-progress">
              {done.progress.concepts.map((c) => (
                <li key={c.conceptId}>
                  <span>{c.title}</span>
                  <span className="sx-bar"><i style={{ width: `${Math.round(c.mastery * 100)}%` }} /></span>
                </li>
              ))}
            </ul>
          )}
          {handedOn ? (
            <p className="sx-muted">Asked for in the chat. The next exercise opens below.</p>
          ) : (
            <div className="sx-actions">
              <button type="button" className="sx-button" disabled={busy} onClick={openNext}>{busy ? "Opening…" : "Next exercise"}</button>
              {done && <span className="sx-muted">{done.next.title}, level {done.next.level}. {done.next.why}</span>}
            </div>
          )}
        </div>
      )}

      {error && <p className="sx-error" role="alert">{error}</p>}

      {!reflected && api.explain && (
        <form className="sx-ask" onSubmit={ask}>
          <input value={question} maxLength={600} onChange={(e) => setQuestion(e.target.value)} placeholder="Stuck? Ask about this exercise" aria-label="Ask about this exercise" />
          <button type="submit" className="sx-chip" disabled={asking || !question.trim()}>{asking ? "…" : "Ask"}</button>
          {answer && <p className="sx-answer">{answer}</p>}
        </form>
      )}
    </div>
  );
}
