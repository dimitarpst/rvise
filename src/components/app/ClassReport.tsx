import type { classOverview } from "@/core/service";
import { Count, Reveal } from "@/components/app/motion";

type View = Awaited<ReturnType<typeof classOverview>>;

const percent = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Where a class goes wrong, in totals. It leads with the one thing to act on, then lists the concepts
 * from weakest to strongest. The same report for the open demo course and for a lecturer's own course.
 */
export function ClassReport({ view }: { view: View }) {
  const worst = view.concepts
    .flatMap((c) => c.misconceptions.map((m) => ({ ...m, concept: c.title, source: c.source })))
    .sort((a, b) => b.learners - a.learners)[0];
  const tried = view.concepts.filter((c) => c.attempted > 0).sort((a, b) => (a.firstTryRate ?? 1) - (b.firstTryRate ?? 1));
  const untried = view.concepts.filter((c) => c.attempted === 0);
  const stuck = tried[0];
  const lead = worst
    ? { title: worst.text, detail: `${count(worst.learners, "student", "students")} showed it, in ${count(worst.exercises, "exercise", "exercises")}. ${worst.concept}, ${worst.source}.` }
    : stuck && (stuck.firstTryRate ?? 1) < 1
      ? { title: stuck.title, detail: `Only ${percent(stuck.firstTryRate)} of attempts were right on the first try. ${stuck.source}.` }
      : null;
  return (
    <Reveal stagger={0.1} className="grid gap-6">
      {view.fixedButCouldNotSayWhy.learners > 0 && (
        <section className="rounded-3xl border bg-card p-5 sm:p-6">
          <p className="flex flex-wrap items-baseline gap-x-3">
            <b className="text-6xl font-bold tracking-tight text-mark tabular-nums sm:text-7xl"><Count to={view.fixedButCouldNotSayWhy.learners} /></b>
            <span className="text-xl font-semibold text-muted-foreground">of {count(view.learners, "student", "students")}</span>
          </p>
          <p className="mt-2 text-xl font-semibold">fixed it but couldn&rsquo;t say why</p>
          <p className="mt-1 text-sm text-muted-foreground">
            They found what was wrong, then gave a wrong reason or said they didn&rsquo;t know. {count(view.fixedButCouldNotSayWhy.exercises, "exercise", "exercises")} in all.
          </p>
        </section>
      )}
      {lead && (
        <section className="rounded-3xl border border-mark bg-mark/10 p-5 sm:p-6">
          <p className="text-sm font-semibold text-mark">Open your next lecture with this</p>
          <p className="mt-1 text-xl font-semibold sm:text-2xl">{lead.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{lead.detail}</p>
        </section>
      )}

      {tried.length > 0 && (
        <section className="grid gap-2">
          <h3 className="font-semibold">Concepts, weakest first</h3>
          <ul className="grid gap-2">
            {tried.map((c) => {
              const rate = Math.round((c.firstTryRate ?? 0) * 100);
              return (
                <li key={c.conceptId} className="grid gap-3 rounded-3xl border bg-card p-4 sm:p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <div className="min-w-0">
                      <p className="font-semibold">{c.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {c.source} · {count(c.learners, "student", "students")} · {c.attempted} tried, {c.solved} solved
                      </p>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      <b className="text-2xl text-foreground tabular-nums"><Count to={rate} suffix="%" /></b> right first try
                    </p>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-accent">
                    <div className={`fill-in-width h-full rounded-full ${rate < 50 ? "bg-mark" : "bg-ok"}`} style={{ width: `${rate}%` }} />
                  </div>
                  {c.reasons.explained + c.reasons.partly + c.reasons.wrongReason + c.reasons.didNotKnow > 0 && (
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="text-foreground">Asked why it was wrong:</span>
                      <span><b className="text-ok tabular-nums">{c.reasons.explained}</b> explained it</span>
                      <span><b className="text-foreground tabular-nums">{c.reasons.partly}</b> partly</span>
                      <span><b className="text-mark tabular-nums">{c.reasons.wrongReason}</b> wrong reason</span>
                      <span><b className="text-mark tabular-nums">{c.reasons.didNotKnow}</b> didn&rsquo;t know</span>
                    </p>
                  )}
                  {(c.misconceptions.length > 0 || c.fixedButCouldNotSayWhy.learners > 0) && (
                    <ul className="grid gap-1 text-sm">
                      {c.misconceptions.map((m) => (
                        <li key={m.code} className="flex justify-between gap-3">
                          <span><span className="text-mark">Wrong idea:</span> {m.text}</span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">{count(m.learners, "student", "students")}</span>
                        </li>
                      ))}
                      {c.fixedButCouldNotSayWhy.learners > 0 && (
                        <li className="flex justify-between gap-3">
                          <span>Solved it but couldn&rsquo;t say why</span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">{count(c.fixedButCouldNotSayWhy.learners, "student", "students")}</span>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {untried.length > 0 && tried.length > 0 && (
        <p className="text-sm text-muted-foreground">Nobody has tried yet: {untried.map((c) => c.title).join(", ")}.</p>
      )}

      {view.reflections.length > 0 && (
        <section className="grid gap-2">
          <h3 className="font-semibold">In the students&rsquo; words</h3>
          <ul className="grid gap-2 rounded-3xl border bg-card p-5 text-sm">
            {view.reflections.map((r, i) => (
              <li key={i} className="text-muted-foreground">
                <span className="text-foreground">&ldquo;{r.text}&rdquo;</span> {view.concepts.find((c) => c.conceptId === r.conceptId)?.title}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Reveal>
  );
}
