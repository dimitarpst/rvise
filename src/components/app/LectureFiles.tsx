"use client";

import { FileText, Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { proposeAction, removeLectureAction } from "@/app/account-actions";
import { Button } from "@/components/ui/button";

type LectureFile = { file: string; slides: number; characters: number };

/** The lecture files of a course: drop or choose one or several PDFs, read the concepts from them, remove one. */
export function LectureFiles({ courseId, files }: { courseId: string; files: LectureFile[] }) {
  const [status, setStatus] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const read = async (file: string) => {
    setStatus(`Reading the concepts from ${file}. This takes about a minute.`);
    const r = await proposeAction(courseId, file);
    if (!r.ok) return void toast.error(r.error);
    const dropped = r.data.dropped.length;
    toast.success(`${r.data.added.length} concepts read from ${file}.${dropped ? ` ${dropped} items didn't pass the checks and were left out.` : ""}`);
  };

  const upload = async (chosen: File[]) => {
    const pdfs = chosen.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (!pdfs.length) return void (chosen.length && toast.error("Only PDF files can be read."));
    try {
      for (const pdf of pdfs) {
        setStatus(`Uploading ${pdf.name}`);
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

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!status) void upload([...e.dataTransfer.files]);
  };

  return (
    <div className="grid gap-3">
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => upload([...(e.target.files ?? [])])} />
      <button
        type="button"
        disabled={!!status}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`grid w-full place-items-center gap-2 rounded-3xl border-2 border-dashed px-6 text-center transition-colors ${files.length ? "py-8" : "py-14"} ${over ? "border-mark bg-mark/10" : "border-foreground/20 hover:border-foreground/50"} disabled:cursor-progress`}
      >
        {status ? (
          <>
            <Loader2 className="size-7 animate-spin text-mark" />
            <span className="font-medium" role="status">{status}</span>
            <span className="text-sm text-muted-foreground">Keep this page open.</span>
          </>
        ) : (
          <>
            <Upload className="size-7 text-muted-foreground" />
            <span className="font-medium">{over ? "Drop it" : files.length ? "Drop another lecture here" : "Drop your lecture slides here"}</span>
            <span className="text-sm text-muted-foreground">PDF, one or several. Or click to choose.</span>
          </>
        )}
      </button>
      {files.map((f) => (
        <div key={f.file} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border bg-card px-5 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <FileText className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="truncate font-medium">{f.file}</p>
              <p className="text-sm text-muted-foreground">{f.slides} slides</p>
            </div>
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="rounded-full" disabled={!!status} onClick={() => again(f.file)}>Read again</Button>
            <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" disabled={!!status} onClick={() => remove(f.file)}>Remove</Button>
          </div>
        </div>
      ))}
    </div>
  );
}
