import { Skeleton } from "@/components/ui/skeleton";

// One skeleton per section, each in the shape of what it stands in for, so a page fills in piece by piece
// and nothing jumps when a piece arrives.

const bar = "rounded-full bg-accent";

/** The dark "up next" card on the student's home. */
export function HeroSkeleton() {
  return (
    <div className="grid gap-4 rounded-3xl bg-primary/85 p-6 sm:p-8" aria-hidden>
      <div className="grid gap-3">
        <Skeleton className="h-4 w-20 rounded-full bg-primary-foreground/20" />
        <Skeleton className="h-9 w-72 max-w-full rounded-full bg-primary-foreground/20" />
        <Skeleton className="h-4 w-96 max-w-full rounded-full bg-primary-foreground/20" />
      </div>
      <Skeleton className="h-10 w-44 rounded-full bg-primary-foreground/20" />
    </div>
  );
}

/** A list of cards with a title, a progress bar and a line of detail. */
export function RowsSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <ul className="grid gap-2" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="grid gap-3 rounded-3xl border bg-card p-4 sm:p-5">
          <div className="flex justify-between gap-4">
            <Skeleton className={`h-5 w-56 max-w-[60%] ${bar}`} />
            <Skeleton className={`h-4 w-10 ${bar}`} />
          </div>
          <Skeleton className={`h-2 w-full ${bar}`} />
          <Skeleton className={`h-4 w-40 ${bar}`} />
        </li>
      ))}
    </ul>
  );
}

/** A page title with a line above and below it. */
export function TitleSkeleton() {
  return (
    <div className="grid gap-2" aria-hidden>
      <Skeleton className={`h-4 w-16 ${bar}`} />
      <Skeleton className={`h-9 w-80 max-w-full ${bar}`} />
    </div>
  );
}

/** One line of text. */
export function LineSkeleton({ className = "w-64" }: { className?: string }) {
  return <Skeleton className={`h-4 max-w-full ${bar} ${className}`} aria-hidden />;
}

/** The course code banner, or the three setup steps, on a lecturer's course. */
export function BannerSkeleton() {
  return <Skeleton className="h-28 rounded-3xl bg-card" aria-hidden />;
}

/** A grid of course cards on the lecturer's home. */
export function CardsSkeleton({ cards = 2 }: { cards?: number }) {
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-hidden>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="grid gap-3 rounded-3xl border bg-card p-5">
          <Skeleton className={`h-5 w-48 max-w-[70%] ${bar}`} />
          <Skeleton className={`h-4 w-32 ${bar}`} />
          <Skeleton className={`h-8 w-40 ${bar}`} />
        </div>
      ))}
    </div>
  );
}

/** The tab strip of a course with the first rows of its content. */
export function TabsSkeleton() {
  return (
    <div className="grid gap-5" aria-hidden>
      <Skeleton className="h-10 w-64 rounded-full bg-secondary" />
      <RowsSkeleton rows={3} />
    </div>
  );
}

/** The class report: the highlighted finding, then concepts. */
export function ReportSkeleton() {
  return (
    <div className="grid gap-6" aria-hidden>
      <Skeleton className="h-28 rounded-3xl bg-mark/10" />
      <RowsSkeleton rows={3} />
    </div>
  );
}
