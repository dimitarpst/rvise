import { Count } from "@/components/app/motion";

/** One number with its label, for the top row of a dashboard. */
export function Stat({ value, label, note }: { value: string | number; label: string; note?: string }) {
  return (
    <div className="rounded-3xl border bg-card p-5">
      <p className="text-3xl font-bold tabular-nums">{typeof value === "number" ? <Count to={value} /> : value}</p>
      <p className="mt-1 text-sm font-medium">{label}</p>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}
