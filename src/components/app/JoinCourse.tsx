"use client";

import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { joinAction } from "@/app/account-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

/** "Join a course": a button that opens the six boxes for the lecturer's code. It joins as soon as the last one is filled. */
export function JoinCourse({ length, filled = false }: { length: number; filled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  const join = (typed: string) =>
    start(async () => {
      const r = await joinAction(typed);
      setCode("");
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.alreadyJoined ? `You are already in ${r.data.title}.` : `You joined ${r.data.title}.`);
      setOpen(false);
      router.push(`/dashboard/${r.data.courseId}`);
    });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={filled ? "default" : "outline"} className="rounded-full px-5">
          <Plus /> Join a course
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Join a course</DialogTitle>
          <DialogDescription>Type the {length}-character code your lecturer showed.</DialogDescription>
        </DialogHeader>
        <InputOTP maxLength={length} value={code} onChange={(v) => setCode(v.toUpperCase())} onComplete={join} disabled={busy} autoFocus
          pattern={REGEXP_ONLY_DIGITS_AND_CHARS} aria-label="Course code" containerClassName="justify-center py-2">
          <InputOTPGroup>
            {Array.from({ length }, (_, i) => (
              <InputOTPSlot key={i} index={i} className="size-11 border-foreground/25 font-mono text-lg uppercase sm:size-12" />
            ))}
          </InputOTPGroup>
        </InputOTP>
        <p className="text-center text-sm text-muted-foreground" role="status">{busy ? "Joining…" : "Capitals or not, it doesn't matter."}</p>
      </DialogContent>
    </Dialog>
  );
}
