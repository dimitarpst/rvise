"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Repeat } from "lucide-react";
import AnimatedContent from "@/components/AnimatedContent";
import Magnet from "@/components/Magnet";
import SplitText from "@/components/SplitText";
import { Button } from "@/components/ui/button";
import { app } from "@/config/app";

const ROUND = [
  ["Challenge", "A diagram from your lecture, with exactly one planted mistake."],
  ["Action", "You repair it by hand: drag, connect, correct."],
  ["Feedback", "You hear which step of the reasoning broke, and get a hint. Not the answer."],
  ["Reflection", "One sentence from you on why it was wrong."],
  ["Progress", "The next diagram is harder, and built around what you just missed."],
] as const;

const STEP_MS = 2600;

/** One round of practice as a sequence that plays itself: the step in play is lit, the rail fills toward the next. */
function Round() {
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (held || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setActive(step => (step + 1) % ROUND.length), STEP_MS);
    return () => clearInterval(timer);
  }, [held]);

  return (
    <section className="grid gap-4">
      <p className="font-mono text-sm text-muted-foreground">One round</p>
      <AnimatedContent
        trigger="mount"
        delay={0.85}
        distance={36}
        duration={0.7}
        stagger={0.09}
        role="list"
        className="grid gap-x-3 gap-y-4 sm:grid-cols-5"
      >
        {ROUND.map(([title, text], i) => {
          const last = i === ROUND.length - 1;
          return (
            <div
              key={title}
              role="listitem"
              className="grid grid-rows-[auto_1fr] gap-3"
              onMouseEnter={() => {
                setActive(i);
                setHeld(true);
              }}
              onMouseLeave={() => setHeld(false)}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-full font-mono text-sm transition-colors duration-300 ${
                    i <= active ? "bg-mark text-primary-foreground" : "border bg-card text-muted-foreground"
                  }`}
                >
                  {i + 1}
                </span>
                {last ? (
                  <Repeat
                    className={`size-4 transition-colors duration-300 ${i === active ? "text-mark" : "text-muted-foreground"}`}
                    aria-hidden="true"
                  />
                ) : (
                  <span className="hidden h-0.5 flex-1 overflow-hidden rounded-full bg-border sm:-mr-3 sm:block" aria-hidden="true">
                    <span
                      className="block h-full bg-mark ease-linear"
                      style={{
                        width: i < active || (i === active && !held) ? "100%" : "0%",
                        transitionProperty: "width",
                        transitionDuration: i === active && !held ? `${STEP_MS}ms` : "0ms",
                      }}
                    />
                  </span>
                )}
              </div>
              <div
                className={`h-full rounded-3xl border bg-card p-4 transition duration-500 ${
                  i === active ? "border-mark shadow-lg sm:-translate-y-1" : "opacity-60"
                }`}
              >
                <p className="font-semibold">{title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </div>
            </div>
          );
        })}
      </AnimatedContent>
    </section>
  );
}

export function Landing() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-10">
      <section className="grid gap-5">
        <SplitText
          tag="h1"
          text={app.tagline}
          className="max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl"
          textAlign="left"
          splitType="words, chars"
          effect="rise"
          trigger="load"
          delay={22}
          duration={0.9}
        />
        <AnimatedContent trigger="mount" delay={0.55} distance={28} blur={8} duration={0.8} className="grid gap-5">
          <p className="max-w-2xl text-lg text-muted-foreground">
            AI explains everything on request, so it feels like you understand. Here it hands you a broken diagram
            instead, and you do the thinking.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Magnet padding={50} magnetStrength={4}>
              <Button asChild size="lg" className="rounded-full px-6">
                <Link href="/practice">Fix your first diagram</Link>
              </Button>
            </Magnet>
            <Button asChild size="lg" variant="outline" className="rounded-full px-6">
              <Link href="/join">I have a course code</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full px-6">
              <Link href="/signin?as=lecturer">I teach a course</Link>
            </Button>
          </div>
        </AnimatedContent>
      </section>

      <Round />
    </main>
  );
}
