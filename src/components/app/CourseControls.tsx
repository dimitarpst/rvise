"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { newCodeAction, publishAction } from "@/app/account-actions";
import { Button } from "@/components/ui/button";

/** Publish or unpublish a course, and swap its join code. */
export function CourseControls({ courseId, published, ready }: { courseId: string; published: boolean; ready: boolean }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  const run = (work: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      const r = await work();
      if (!r.ok) return void toast.error(r.error);
      toast.success(done);
      router.refresh();
    });
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="rounded-full" disabled={busy} onClick={() => run(() => newCodeAction(courseId), "New code made. The old one no longer works.")}>
        New code
      </Button>
      {published ? (
        <Button variant="outline" className="rounded-full" disabled={busy} onClick={() => run(() => publishAction(courseId, false), "The course is a draft again.")}>
          Unpublish
        </Button>
      ) : (
        <Button className="rounded-full px-5" disabled={busy || !ready} title={ready ? undefined : "Upload a lecture first"}
          onClick={() => run(() => publishAction(courseId, true), "Published. Students can join with the code.")}>
          Publish
        </Button>
      )}
    </div>
  );
}
