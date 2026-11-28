"use client";

import { useEffect, useState } from "react";
import { explainAction, loadAction, nextAction, openExercise, reflectAction, submitAction, type Result } from "@/app/actions";
import type { PlayerApi } from "@/exercise/api";
import { ExercisePlayer } from "@/exercise/ExercisePlayer";
import { ExerciseSkeleton } from "@/exercise/ExerciseSkeleton";
import "@/exercise/exercise.css";

const RELOADED = "practice.reloaded";

const unwrap = async <T,>(call: Promise<Result<T>>): Promise<T> => {
  let r: Result<T>;
  try {
    r = await call;
  } catch (e) {
    // The site was updated while this page was open, so the page is asking for something the new version
    // no longer has. Everything is kept on the server: load the new page once and carry on.
    if (e instanceof Error && /Server Action|was not found on the server|Failed to fetch/i.test(e.message) && !sessionStorage.getItem(RELOADED)) {
      sessionStorage.setItem(RELOADED, "1");
      location.reload();
      return new Promise<T>(() => {});
    }
    throw new Error("The connection dropped. Reload the page; your progress is saved.");
  }
  sessionStorage.removeItem(RELOADED);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

const api: PlayerApi = {
  load: (id) => unwrap(loadAction(id)),
  submit: (id, code, graph) => unwrap(submitAction(id, code, graph)),
  reflect: (id, code, text) => unwrap(reflectAction(id, code, text)),
  next: (code, course) => unwrap(nextAction(code, course)),
  explain: (id, code, question) => unwrap(explainAction(id, code, question)),
};

/** With a learner the signed-in student practices; without one, an anonymous learner remembered by this browser. */
export function Practice({ storageKey, concept, course, learner, exercise }: { storageKey: string; concept?: string; course?: string; learner?: string; exercise?: string }) {
  const [exerciseId, setExerciseId] = useState<string | null>(exercise ?? null);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = (learnerCode: string | null) =>
    unwrap(openExercise(learnerCode, concept, course)).then(
      (opened) => {
        if (!learner) localStorage.setItem(storageKey, opened.learnerCode);
        setCode(opened.learnerCode);
        setExerciseId(opened.exerciseId);
        // A concept asked for by name is asked for once: a reload carries on where the student is, not back at that concept.
        if (concept) {
          const url = new URL(location.href);
          url.searchParams.delete("concept");
          history.replaceState(null, "", url);
        }
      },
      (e) => setError(e instanceof Error ? e.message : "Couldn't open an exercise."),
    );

  useEffect(() => {
    // Runs once: the stored code decides who is practicing.
    // A link to one exercise (from an assistant that shows no panel) opens that exercise as it is.
    if (!exercise) void open(learner ?? localStorage.getItem(storageKey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid gap-4">
      {exerciseId ? (
        <ExercisePlayer api={api} exerciseId={exerciseId} lesson={{ length: 5, key: code ? `lesson.${code}.${course ?? "default"}` : undefined }} homeHref={learner ? "/dashboard" : "/practice"} />
      ) : (
        error ? <div className="sx sx-card sx-loading">{error}</div> : <ExerciseSkeleton />
      )}
      {code && !learner && (
        <p className="text-center text-sm text-muted-foreground">
          You are anonymous learner <code className="font-mono">{code}</code>.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              localStorage.removeItem(storageKey);
              setCode(null);
              setExerciseId(null);
              setError(null);
              void open(null);
            }}
          >
            Start as a new learner
          </button>
        </p>
      )}
    </div>
  );
}
