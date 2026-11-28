import type { Metadata } from "next";
import { app } from "@/config/app";
import { scrub } from "@/core/scrub";
import { recentSteps } from "@/core/service";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Step log · ${app.displayName}` };
export const dynamic = "force-dynamic";

// Anyone can open this page, so a line shows what happened, not who it was or what they wrote.
const short = (stored: string | null, n: number) => {
  const s = scrub(stored);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

export default function Log() {
  const steps = recentSteps(100);
  return (
    <Stage className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-10">
      <div>
        <Title text="Step log" />
        <p className="text-muted-foreground">
          The last {steps.length} steps, newest first: what was called, through which door, and what came back.
        </p>
      </div>
      <div className="overflow-x-auto rounded-3xl border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground uppercase">
            <tr>
              {["Time (UTC)", "Via", "Action", "Learner", "OK", "ms", "Input", "Output"].map((h) => (
                <th key={h} className="px-3 py-2 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono text-xs">
            {steps.map((s) => (
              <tr key={s.id} className="border-t align-top">
                <td className="px-3 py-1.5 whitespace-nowrap">{new Date(s.at).toISOString().slice(11, 19)}</td>
                <td className="px-3 py-1.5">{s.via}</td>
                <td className="px-3 py-1.5 font-semibold">{s.action}</td>
                <td className="px-3 py-1.5 whitespace-nowrap">{s.learner?.slice(0, 4) ?? ""}</td>
                <td className={`px-3 py-1.5 ${s.ok ? "text-ok" : "text-mark"}`}>{s.ok ? "yes" : "no"}</td>
                <td className="px-3 py-1.5 tabular-nums">{s.ms}</td>
                <td className="px-3 py-1.5 break-all text-muted-foreground">{short(s.input, 90)}</td>
                <td className="px-3 py-1.5 break-all text-muted-foreground">{short(s.output, 160)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Stage>
  );
}
