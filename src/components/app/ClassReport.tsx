import type { classOverview } from "@/core/service";
import { ConceptChart } from "./ConceptChart";

type View = Awaited<ReturnType<typeof classOverview>>;

const percent = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Where a class goes wrong, in totals. The same report for the open demo course and for a lecturer's own course. */
export function ClassReport({ view }: { view: View }) {
  const worst = view.concepts
    .flatMap((c) => c.misconceptions.map((m) => ({ ...m, concept: c.title, source: c.source })))
    .sort((a, b) => b.learners - a.learners)[0];
  const stuck = [...view.concepts].filter((c) => c.attempted > 0).sort((a, b) => (a.firstTryRate ?? 1) - (b.firstTryRate ?? 1))[0];
  const tried = view.concepts.filter((c) => c.attempted > 0);
  return (
    <div className="grid gap-6">
      {worst ? (
        <section className="rounded-3xl border border-mark bg-mark/10 p-5">
          <p className="text-sm font-semibold text-mark">Open the next lecture with this</p>
          <p className="mt-1 text-xl font-semibold">{worst.text}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {count(worst.learners, "student", "students")} showed it, in {count(worst.exercises, "exercise", "exercises")}. {worst.concept}, {worst.source}.
          </p>
        </section>
      ) : stuck && (stuck.firstTryRate ?? 1) < 1 ? (
        <section className="rounded-3xl border border-mark bg-mark/10 p-5">
          <p className="text-sm font-semibold text-mark">Open the next lecture with this</p>
          <p className="mt-1 text-xl font-semibold">{stuck.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Only {percent(stuck.firstTryRate)} of attempts were right on the first try. {stuck.source}.
          </p>
        </section>
      ) : null}

      {tried.length > 1 && (
        <section className="rounded-3xl border bg-card p-5">
          <h2 className="font-semibold">Right on the first try, by concept</h2>
          <ConceptChart concepts={tried.map((c) => ({ title: c.title, rate: Math.round((c.firstTryRate ?? 0) * 100) }))} />
        </section>
      )}

      <section className="grid gap-3 md:grid-cols-2">
        {view.concepts.map((c) => {
          const most = Math.max(1, ...c.misconceptions.map((m) => m.learners));
          return (
            <article key={c.conceptId} className="rounded-3xl border bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{c.title}</h3>
                  <p className="text-sm text-muted-foreground">{c.source}</p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-bold tabular-nums">{percent(c.firstTryRate)}</p>
                  <p className="text-xs text-muted-foreground">right first try</p>
                </div>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {count(c.learners, "student", "students")}, {c.attempted} attempted, {c.solved} solved
              </p>
              {c.fixedButCouldNotSayWhy.learners > 0 && (
                <p className="mt-3 rounded-2xl bg-secondary px-3 py-2 text-sm">
                  <b>{count(c.fixedButCouldNotSayWhy.learners, "student", "students")}</b> fixed it but couldn&rsquo;t say why.
                </p>
              )}
              {c.misconceptions.length ? (
                <ul className="mt-3 grid gap-2">
                  {c.misconceptions.map((m) => (
                    <li key={m.code} className="grid gap-1 text-sm">
                      <div className="flex justify-between gap-3">
                        <span>{m.text}</span>
                        <span className="shrink-0 text-muted-foreground tabular-nums">{m.learners}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-accent">
                        <div className="h-full rounded-full bg-mark" style={{ width: `${(m.learners / most) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">{c.attempted ? "No wrong ideas seen yet." : "Nobody has tried this yet."}</p>
              )}
            </article>
          );
        })}
      </section>

      {view.reflections.length > 0 && (
        <section className="rounded-3xl border bg-card p-5">
          <h2 className="font-semibold">In the students&rsquo; words</h2>
          <ul className="mt-2 grid gap-2 text-sm">
            {view.reflections.map((r, i) => (
              <li key={i} className="text-muted-foreground">
                <span className="text-foreground">&ldquo;{r.text}&rdquo;</span> {view.concepts.find((c) => c.conceptId === r.conceptId)?.title}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
