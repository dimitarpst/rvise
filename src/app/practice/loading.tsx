import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8" aria-busy="true" aria-label="Loading the exercise">
      <div className="grid gap-4 rounded-3xl bg-card p-5">
        <Skeleton className="h-4 w-28 rounded-full bg-accent" />
        <Skeleton className="h-7 w-56 rounded-full bg-accent" />
        <Skeleton className="h-4 w-full rounded-full bg-accent" />
        <Skeleton className="h-72 rounded-2xl bg-background" />
        <Skeleton className="h-10 w-36 rounded-full bg-accent" />
      </div>
    </main>
  );
}
