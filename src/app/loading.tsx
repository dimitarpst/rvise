import { Skeleton } from "@/components/ui/skeleton";

// Shown while any page is on its way: the shape of a page, so nothing jumps when it arrives.
export default function Loading() {
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-10" aria-busy="true" aria-label="Loading">
      <div className="grid gap-2">
        <Skeleton className="h-4 w-32 rounded-full bg-accent" />
        <Skeleton className="h-9 w-72 max-w-full rounded-full bg-accent" />
      </div>
      <Skeleton className="h-40 rounded-3xl bg-card" />
      <div className="grid gap-3">
        <Skeleton className="h-20 rounded-3xl bg-card" />
        <Skeleton className="h-20 rounded-3xl bg-card" />
        <Skeleton className="h-20 rounded-3xl bg-card" />
      </div>
    </main>
  );
}
