"use client";

import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import AnimatedContent from "@/components/AnimatedContent";
import ClickSpark from "@/components/ClickSpark";
import CountUp from "@/components/CountUp";
import DotGrid from "@/components/DotGrid";
import SplitText from "@/components/SplitText";
import { useDark } from "@/components/app/Theme";

/**
 * The site's motion, in one place, built on React Bits. Pages use these instead of the raw components,
 * so every page moves the same way.
 */

/** The house palette as plain hex: canvases can't read CSS variables. */
const LIGHT = { dot: "#c4bcbc", mark: "#c8402a" };
const DARK = { dot: "#3d3d3d", mark: "#ff8a70" };
const usePalette = () => (useDark() ? DARK : LIGHT);

/** The exercise itself stays still: nothing may compete with the diagram. */
const quiet = (path: string | null) => !!path?.startsWith("/practice");

/** The dotted paper behind every page. Dots near the pointer turn red and step aside. */
export function Backdrop() {
  const still = quiet(usePathname());
  const { dot, mark } = usePalette();
  return (
    <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden="true">
      <DotGrid dotSize={4} gap={26} baseColor={dot} activeColor={mark} proximity={170} mouseInteraction={!still} clickShock={!still} />
    </div>
  );
}

/** A small red spark where you click, on every page but the exercise. */
export function Sparks({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { mark } = usePalette();
  return (
    <ClickSpark
      sparkColor={mark}
      sparkCount={7}
      sparkSize={9}
      sparkRadius={20}
      sparkWidth={2}
      duration={420}
      disabled={quiet(path)}
      className="flex min-h-full flex-1 flex-col"
    >
      {children}
    </ClickSpark>
  );
}

/**
 * A page: it comes up as one piece. Takes the classes a <main> would.
 * It must not stagger its children: some of them arrive later (Suspense), and moving them before React
 * has taken them over breaks hydration. Sections that should come up on their own use Reveal.
 */
export function Stage(props: ComponentProps<typeof AnimatedContent>) {
  return <AnimatedContent role="main" trigger="mount" distance={26} duration={0.6} {...props} />;
}

/** Anything that arrives on its own (a section that loaded later, a list): comes up, and can stagger its children. */
export function Reveal(props: ComponentProps<typeof AnimatedContent>) {
  return <AnimatedContent trigger="mount" distance={20} duration={0.55} {...props} />;
}

/** A page title: the letters rise in. */
export function Title({ text, className = "text-3xl font-bold tracking-tight" }: { text: string; className?: string }) {
  return (
    <SplitText tag="h1" text={text} className={className} textAlign="left" splitType="words, chars" effect="rise" trigger="load" delay={18} duration={0.7} />
  );
}

/** A number that counts up to its value. */
export function Count({ to, suffix, className }: { to: number; suffix?: string; className?: string }) {
  return <CountUp to={to} suffix={suffix} duration={1.2} trigger="view" className={className} />;
}
