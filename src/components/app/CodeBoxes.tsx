"use client";

import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

/** The six boxes for a course code, on the join page. Filling the last one opens that course's join page. */
export function CodeBoxes({ length }: { length: number }) {
  const [code, setCode] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <InputOTP maxLength={length} value={code} onChange={(v) => setCode(v.toUpperCase())} disabled={busy} autoFocus
      onComplete={(typed: string) => start(() => router.push(`/join/${typed.toUpperCase()}`))}
      pattern={REGEXP_ONLY_DIGITS_AND_CHARS} aria-label="Course code" containerClassName="justify-start">
      <InputOTPGroup>
        {Array.from({ length }, (_, i) => (
          <InputOTPSlot key={i} index={i} className="size-12 border-foreground/25 bg-card font-mono text-xl uppercase sm:size-14" />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
