"use client";

import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";

const config = { rate: { label: "Right first try", color: "var(--chart-1)" } } satisfies ChartConfig;

/** First-try rate per concept, weakest at the top. */
export function ConceptChart({ concepts }: { concepts: { title: string; rate: number }[] }) {
  const data = [...concepts].sort((a, b) => a.rate - b.rate);
  return (
    <ChartContainer config={config} className="mt-2 w-full" style={{ height: data.length * 44 + 16 }}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 40, top: 0, bottom: 0 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" domain={[0, 100]} hide />
        <YAxis type="category" dataKey="title" tickLine={false} axisLine={false} width={170} />
        <Bar dataKey="rate" fill="var(--color-rate)" radius={6} barSize={18}>
          <LabelList dataKey="rate" position="right" formatter={(v: unknown) => `${v}%`} className="fill-foreground" />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
