"use client";

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

const config = { solved: { label: "Solved", color: "var(--chart-2)" } } satisfies ChartConfig;
const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Exercises solved per day. */
export function DaysChart({ days }: { days: { day: string; solved: number }[] }) {
  return (
    <ChartContainer config={config} className="h-40 w-full">
      <BarChart data={days} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={short} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(v) => short(String(v))} />} />
        <Bar dataKey="solved" fill="var(--color-solved)" radius={6} />
      </BarChart>
    </ChartContainer>
  );
}
