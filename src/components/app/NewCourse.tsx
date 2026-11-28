"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { createCourseAction } from "@/app/account-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The button and dialog a lecturer starts a course with. */
export function NewCourse() {
  const [title, setTitle] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  const create = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await createCourseAction(title);
      if (!r.ok) return void toast.error(r.error);
      router.push(`/teach/${r.data}`);
    });
  };
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button className="rounded-full px-5">New course</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={create} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New course</DialogTitle>
            <DialogDescription>It stays a draft, hidden from students, until you publish it.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="course-title">Course title</Label>
            <Input id="course-title" value={title} maxLength={80} autoFocus onChange={(e) => setTitle(e.target.value)} placeholder="Algorithms and Data Structures" />
          </div>
          <DialogFooter>
            <Button type="submit" className="rounded-full" disabled={busy || title.trim().length < 3}>{busy ? "Creating…" : "Create course"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
