"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** A button that copies a piece of text and says so. */
export function CopyText({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(text).then(() => {
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    });
  return (
    <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={copy}>
      {done ? <Check /> : <Copy />} {done ? "Copied" : label}
    </Button>
  );
}
