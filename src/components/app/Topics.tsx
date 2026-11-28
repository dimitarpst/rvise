import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Reveal, Stage, Title } from "@/components/app/motion";
import { Badge } from "@/components/ui/badge";
import { topics } from "@/core/service";

/**
 * Where someone without a course starts: the topics anyone may try. Each opens on the same short lesson,
 * which goes through the kinds of exercise that topic has.
 */
export async function Topics({ signedIn }: { signedIn: boolean }) {
  const list = await topics("web");
  return (
    <Stage className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Title text="Pick a topic" />
        <p className="mt-1 text-muted-foreground">
          A short lesson on something you half know. Every exercise has exactly one planted mistake: find it, fix it, say why.
        </p>
      </div>
      <Reveal role="list" stagger={0.07} className="grid gap-3 sm:grid-cols-2">
        {list.map((t) => (
          <Link key={t.courseId} role="listitem" href={`/practice?course=${t.courseId}`}
            className="group grid content-between gap-4 rounded-3xl border bg-card p-5 transition-colors hover:border-foreground">
            <div className="grid gap-2">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold">{t.title}</h2>
                <ArrowRight className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">Starts with: {t.first}</p>
            </div>
            <div className="grid gap-2">
              <div className="flex flex-wrap gap-1.5">
                {t.kinds.map((kind) => (
                  <Badge key={kind} variant="secondary">{kind}</Badge>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                {t.concepts} {t.concepts === 1 ? "concept" : "concepts"}
                {t.learners > 0 && ` · ${t.learners} ${t.learners === 1 ? "learner" : "learners"} so far`}
              </p>
            </div>
          </Link>
        ))}
      </Reveal>
      <p className="text-sm text-muted-foreground">
        {signedIn ? (
          <>Have a code from your lecturer? <Link href="/dashboard" className="underline">Join your course</Link>.</>
        ) : (
          <>Have a code from your lecturer? <Link href="/join" className="underline">Join your course</Link>. Nothing here needs an account.</>
        )}
      </p>
    </Stage>
  );
}
