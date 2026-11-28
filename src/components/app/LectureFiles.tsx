"use client";

import { FileText, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { proposeAction, removeLectureAction } from "@/app/account-actions";
import { Button } from "@/components/ui/button";

type LectureFile = { file: string; slides: number; characters: number };

/** The lecture files of a course: upload one or several PDFs, read the concepts from them, remove one. */
export function LectureFiles({ courseId, files }: { courseId: string; files: LectureFile[] }) {
  const [status, setStatus] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const read = async (file: string) => {
    setStatus(`Reading the concepts from ${file}. This takes about a minute…`);
    const r = await proposeAction(courseId, file);
    if (!r.ok) return void toast.error(r.error);
    const dropped = r.data.dropped.length;
    toast.success(`${r.data.added.length} concepts read from ${file}.${dropped ? ` ${dropped} items were dropped by the checks.` : ""}`);
  };

  const upload = async (chosen: FileList | null) => {
    if (!chosen?.length) return;
    try {
      for (const pdf of chosen) {
        setStatus(`Uploading ${pdf.name}…`);
        const body = new FormData();
        body.set("courseId", courseId);
        body.set("file", pdf);
        const res = await fetch("/api/lecture", { method: "POST", body });
        const out = (await res.json()) as { file?: string; slides?: number; error?: string };
        if (!res.ok || !out.file) {
          toast.error(`${pdf.name}: ${out.error ?? "the upload failed."}`);
          continue;
        }
        router.refresh();
        await read(out.file);
        router.refresh();
      }
    } catch {
      toast.error("The upload didn't go through. Check your connection and try again.");
    } finally {
      setStatus(null);
      if (input.current) input.current.value = "";
    }
  };

  const again = async (file: string) => {
    try {
      await read(file);
      router.refresh();
    } finally {
      setStatus(null);
    }
  };

  const remove = async (file: string) => {
    const r = await removeLectureAction(courseId, file);
    if (!r.ok) return void toast.error(r.error);
    router.refresh();
  };

  return (
    <div className="grid gap-2">
      {files.map((f) => (
        <div key={f.file} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border bg-card px-5 py-3">
          <div className="flex items-center gap-3">
            <FileText className="size-5 text-muted-foreground" />
            <div>
              <p className="font-medium">{f.file}</p>
              <p className="text-sm text-muted-foreground">{f.slides} slides</p>
            </div>
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="rounded-full" disabled={!!status} onClick={() => again(f.file)}>Read concepts again</Button>
            <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" disabled={!!status} onClick={() => remove(f.file)}>Remove</Button>
          </div>
        </div>
      ))}
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => upload(e.target.files)} />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={files.length ? "outline" : "default"} className="rounded-full px-5" disabled={!!status} onClick={() => input.current?.click()}>
          <Upload /> {files.length ? "Add another lecture" : "Upload lecture PDF"}
        </Button>
        {status && <p className="text-sm text-muted-foreground" role="status">{status}</p>}
      </div>
    </div>
  );
}
