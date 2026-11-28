"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteCourseAction } from "@/app/account-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type DeleteCourseProps = {
  courseId: string;
  title: string;
  published: boolean;
  students: number;
  /** Where to go after deletion; omit to refresh the current page. */
  redirectTo?: string;
  /** Icon-only trigger for tight spaces like a course card. */
  compact?: boolean;
};

/** Button and confirmation dialog for permanently deleting a lecturer's course. */
export function DeleteCourse({ courseId, title, published, students, redirectTo, compact = false }: DeleteCourseProps) {
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const router = useRouter();

  const remove = () =>
    start(async () => {
      const r = await deleteCourseAction(courseId);
      if (!r.ok) return void toast.error(r.error);
      setOpen(false);
      toast.success(`Deleted "${title}".`);
      if (redirectTo) {
        router.push(redirectTo);
      } else {
        router.refresh();
      }
    });

  const detail = students > 0
    ? `This permanently deletes "${title}", its uploaded lectures, concepts, and the practice history of ${students} ${students === 1 ? "student" : "students"}. It can't be undone.`
    : published
      ? `This permanently deletes "${title}", its uploaded lectures, and its concepts. The join code will stop working. It can't be undone.`
      : `This permanently deletes the draft "${title}" along with any uploaded lectures and concepts. It can't be undone.`;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="icon-sm" className="rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Delete ${title}`} title={`Delete ${title}`}>
            <Trash2 />
          </Button>
        ) : (
          <Button variant="destructive" className="rounded-full">
            <Trash2 /> Delete
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete course?</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" className="rounded-full" disabled={busy}>Cancel</Button>
          </DialogClose>
          <Button variant="destructive" className="rounded-full" disabled={busy} onClick={remove}>
            {busy ? "Deleting…" : "Delete course"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
