"use client";

import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { joinAction } from "@/app/account-actions";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

/** The six boxes a student types the lecturer's code into. It joins as soon as the last one is filled. */
export function JoinCourse({ length }: { length: number }) {
  const [code, setCode] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  const join = (typed: string) =>
    start(async () => {
      const r = await joinAction(typed);
      setCode("");
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.alreadyJoined ? `You are already in ${r.data.title}.` : `You joined ${r.data.title}.`);
      router.refresh();
    });
  return (
    <InputOTP maxLength={length} value={code} onChange={(v) => setCode(v.toUpperCase())} onComplete={join} disabled={busy}
      pattern={REGEXP_ONLY_DIGITS_AND_CHARS} aria-label="Course code" containerClassName="justify-start">
      <InputOTPGroup>
        {Array.from({ length }, (_, i) => (
          <InputOTPSlot key={i} index={i} className="size-11 border-foreground/25 bg-card font-mono text-lg uppercase" />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
