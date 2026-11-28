"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { ThemeProvider, useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

/** Light or dark. Follows the device until the visitor picks one; the pick is remembered. */
export function Theme({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}

const noop = () => () => {};
/** False on the server and during hydration, true after: the theme is only known in the browser. */
const useInBrowser = () => useSyncExternalStore(noop, () => true, () => false);

/** True when the page is showing dark. False until the browser knows. */
export function useDark() {
  const { resolvedTheme } = useTheme();
  return useInBrowser() && resolvedTheme === "dark";
}

/** One button: click to switch between light and dark. */
export function ThemeSwitch() {
  const { setTheme } = useTheme();
  const dark = useDark();
  const next = dark ? "light" : "dark";
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="rounded-full"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => setTheme(next)}
    >
      {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}
